/**
 * app.js - Logique principale de l'application Scan & Prix Leclerc
 * Scanner à la demande (économie de batterie)
 */

import {
  openDB,
  getProduct,
  saveProduct,
  getStorePrice,
  saveStorePrice,
  getCartItems,
  addCartItem,
  updateCartItemQuantity,
  updateCartItemPrice,
  removeCartItem,
  clearCart,
  archiveCart,
  getHistory,
  getSetting,
  setSetting,
  exportAllData,
  importAllData
} from './db.js';
import { fetchProductInfo } from './api.js';
import { BarcodeScanner } from './scanner.js';

// État global
const state = {
  storeId: 'brezet',
  storeName: 'E.Leclerc Clermont Brézet',
  cart: [],
  budget: null,
  activeTab: 'cart', // 'cart' | 'history' | 'catalog'
  pendingProduct: null
};

let scanner = null;

// Initialisation au chargement de la page
document.addEventListener('DOMContentLoaded', async () => {
  await openDB();
  await loadSettings();
  await refreshCartUI();
  setupUIEventListeners();
  initScanner();
  registerServiceWorker();
});

/* ==================== PARAMÈTRES ET ÉTAT ==================== */
async function loadSettings() {
  state.storeId = await getSetting('storeId', 'brezet');
  state.storeName = await getSetting('storeName', 'E.Leclerc Clermont Brézet');
  state.budget = await getSetting('budget', null);

  const budgetInput = document.getElementById('budget-input');
  if (budgetInput && state.budget) {
    budgetInput.value = state.budget;
  }

  const storeBadge = document.getElementById('current-store-badge');
  if (storeBadge) {
    storeBadge.textContent = state.storeName;
  }
}

/* ==================== SCANNER À LA DEMANDE ==================== */
async function initScanner() {
  const videoElem = document.getElementById('scanner-video');
  if (!videoElem) return;

  scanner = new BarcodeScanner(videoElem, onBarcodeDetected);
  await scanner.init();
}

async function openScannerModal() {
  const modal = document.getElementById('scanner-modal');
  const torchBtn = document.getElementById('btn-torch');

  modal.classList.remove('hidden');

  if (scanner) {
    const res = await scanner.start();
    if (res && res.success) {
      if (torchBtn) {
        torchBtn.classList.toggle('hidden', !res.hasTorch);
      }
    } else {
      showToast("⚠️ Impossible d'accéder à la caméra. Vérifiez les autorisations.");
      closeScannerModal();
    }
  }
}

function closeScannerModal() {
  const modal = document.getElementById('scanner-modal');
  modal.classList.add('hidden');

  if (scanner) {
    scanner.stop();
  }
}

/* ==================== TRAITEMENT DU CODE-BARRES SCANNÉ ==================== */
async function onBarcodeDetected(ean) {
  // ÉTEINDRE IMMÉDIATEMENT LA CAMÉRA POUR ÉCONOMISER LA BATTERIE
  closeScannerModal();

  showToast(`🔍 Code scanné : ${ean}`);

  // 1. Chercher le produit (Nom, marque, image)
  const product = await fetchProductInfo(ean);

  // 2. Chercher si un prix existe déjà pour ce magasin
  const storePriceRecord = await getStorePrice(state.storeId, ean);

  if (storePriceRecord && storePriceRecord.price > 0) {
    // PRIX DÉJÀ CONNU ! Ajout direct au panier
    const item = {
      ean: product.ean,
      name: product.name,
      brand: product.brand,
      image: product.image,
      price: storePriceRecord.price,
      quantity: 1
    };

    await addCartItem(item);
    await refreshCartUI();
    showProductAddedFeedback(item, false);
  } else {
    // PRIX INCONNU : Ouvrir la boîte de dialogue de saisie du prix
    openPriceModal(product);
  }
}

/* ==================== MODALE DE SAISIE DE PRIX ==================== */
function openPriceModal(product) {
  state.pendingProduct = product;

  const modal = document.getElementById('price-modal');
  const title = document.getElementById('modal-product-name');
  const eanText = document.getElementById('modal-product-ean');
  const priceInput = document.getElementById('modal-price-input');
  const imgElem = document.getElementById('modal-product-img');
  const apiHint = document.getElementById('modal-api-hint');
  const apiHintText = document.getElementById('modal-api-hint-text');

  title.textContent = product.name || 'Produit sans nom';
  eanText.textContent = `Code : ${product.ean}`;

  // Si l'API en ligne (OpenPrices / dictionnaire) a trouvé un prix indicatif : on le pré-remplit !
  if (product.apiPrice && product.apiPrice > 0) {
    priceInput.value = product.apiPrice.toFixed(2);
    if (apiHint && apiHintText) {
      apiHintText.textContent = `💡 ${product.apiPriceSource || 'Prix indicatif'} : ${product.apiPrice.toFixed(2)} €`;
      apiHint.classList.remove('hidden');
    }
  } else {
    priceInput.value = '';
    if (apiHint) apiHint.classList.add('hidden');
  }

  const zoomBadge = document.querySelector('.modal-zoom-badge');

  if (product.image) {
    imgElem.src = product.image;
    imgElem.dataset.img = product.image;
    imgElem.dataset.name = product.name || '';
    imgElem.classList.remove('hidden');
    if (zoomBadge) zoomBadge.classList.remove('hidden');
  } else {
    imgElem.classList.add('hidden');
    if (zoomBadge) zoomBadge.classList.add('hidden');
  }

  modal.classList.remove('hidden');
  setTimeout(() => {
    priceInput.focus();
    priceInput.select();
  }, 150);
}

function closePriceModal() {
  const modal = document.getElementById('price-modal');
  modal.classList.add('hidden');
  state.pendingProduct = null;
}

async function confirmPriceModal() {
  const priceInput = document.getElementById('modal-price-input');
  const rawPrice = priceInput.value.replace(',', '.');
  const price = parseFloat(rawPrice);

  if (isNaN(price) || price < 0) {
    showToast('⚠️ Entrez un prix valide en euros');
    priceInput.focus();
    return;
  }

  const product = state.pendingProduct;
  if (!product) return;

  // 1. Sauvegarder le prix dans la base de ce magasin pour les prochaines fois !
  await saveStorePrice(state.storeId, product.ean, price);
  await saveProduct(product);

  // 2. Ajouter au panier
  const item = {
    ean: product.ean,
    name: product.name,
    brand: product.brand,
    image: product.image,
    price: price,
    quantity: 1
  };

  await addCartItem(item);
  await refreshCartUI();
  closePriceModal();
  showProductAddedFeedback(item, true);
}

/* ==================== FEEDBACK AJOUT AU PANIER ==================== */
function showProductAddedFeedback(item, isNewPrice) {
  const banner = document.getElementById('scan-feedback-banner');
  const nameEl = document.getElementById('feedback-item-name');
  const priceEl = document.getElementById('feedback-item-price');

  nameEl.textContent = item.name;
  priceEl.textContent = `${item.price.toFixed(2)} €` + (isNewPrice ? ' (prix mémorisé)' : '');

  banner.classList.remove('translate-y-full', 'opacity-0');
  setTimeout(() => {
    banner.classList.add('translate-y-full', 'opacity-0');
  }, 2600);
}

/* ==================== GESTION DU PANIER & CALCULS ==================== */
async function refreshCartUI() {
  state.cart = await getCartItems();

  const cartList = document.getElementById('cart-items-list');
  const totalAmountEl = document.getElementById('total-amount');
  const totalCountEl = document.getElementById('total-count');
  const headerBadgeEl = document.getElementById('header-items-badge');
  const emptyCartMsg = document.getElementById('empty-cart-message');

  let totalAmount = 0;
  let totalCount = 0;

  if (cartList) {
    cartList.innerHTML = '';
  }

  if (state.cart.length === 0) {
    if (emptyCartMsg) emptyCartMsg.classList.remove('hidden');
  } else {
    if (emptyCartMsg) emptyCartMsg.classList.add('hidden');

    state.cart.forEach((item) => {
      const itemSubtotal = item.price * item.quantity;
      totalAmount += itemSubtotal;
      totalCount += item.quantity;

      if (cartList) {
        const itemEl = document.createElement('div');
        itemEl.className = 'cart-item flex items-center justify-between p-3.5 bg-slate-800/80 border border-slate-700/60 rounded-xl mb-2.5 shadow-sm';
        itemEl.innerHTML = `
          <div class="flex items-center space-x-3 flex-1 min-w-0 pr-2">
            ${item.image ? `
              <div class="relative flex-shrink-0 cursor-pointer group">
                <img src="${item.image}" alt="" class="product-thumb-zoom w-12 h-12 object-contain bg-white rounded-lg p-1 border border-slate-700/60 active:scale-95 transition-all" data-img="${item.image}" data-name="${escapeHtml(item.name)}" title="Cliquer pour agrandir" onerror="this.parentElement.remove()">
                <span class="absolute -bottom-1 -right-1 bg-blue-600/90 text-white rounded-full p-0.5 text-[8px] shadow pointer-events-none">🔍</span>
              </div>
            ` : ''}
            <div class="min-w-0 flex-1">
              <h4 class="text-sm font-semibold text-white truncate">${escapeHtml(item.name)}</h4>
              <div class="flex items-center space-x-2 text-xs text-slate-300 mt-0.5">
                <button class="btn-edit-price underline text-blue-400 font-medium" data-id="${item.id}" data-price="${item.price}">
                  ${item.price.toFixed(2)} € / u
                </button>
                <span>•</span>
                <span class="text-emerald-400 font-bold">${itemSubtotal.toFixed(2)} €</span>
              </div>
            </div>
          </div>
          <div class="flex items-center space-x-2 flex-shrink-0">
            <button class="btn-qty-minus w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold flex items-center justify-center text-base" data-id="${item.id}">-</button>
            <span class="w-6 text-center text-white font-bold text-sm">${item.quantity}</span>
            <button class="btn-qty-plus w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold flex items-center justify-center text-base" data-id="${item.id}">+</button>
            <button class="btn-remove-item w-8 h-8 rounded-lg text-rose-400 hover:bg-rose-500/20 flex items-center justify-center ml-1" data-id="${item.id}" title="Supprimer">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            </button>
          </div>
        `;
        cartList.appendChild(itemEl);
      }
    });
  }

  // Mettre à jour les totaux affichés
  const formattedTotal = `${totalAmount.toFixed(2)} €`;
  if (totalAmountEl) totalAmountEl.textContent = formattedTotal;
  if (totalCountEl) totalCountEl.textContent = `${totalCount} article${totalCount > 1 ? 's' : ''} au panier`;
  if (headerBadgeEl) headerBadgeEl.textContent = `${totalCount} article${totalCount > 1 ? 's' : ''}`;

  // Mettre à jour la jauge de budget
  updateBudgetGauge(totalAmount);
}

/* ==================== JAUGE DE BUDGET ==================== */
function updateBudgetGauge(totalAmount) {
  const container = document.getElementById('budget-gauge-container');
  const bar = document.getElementById('budget-progress-bar');
  const text = document.getElementById('budget-status-text');

  if (!state.budget || state.budget <= 0) {
    if (container) container.classList.add('hidden');
    return;
  }

  if (container) container.classList.remove('hidden');

  const percentage = Math.min(Math.round((totalAmount / state.budget) * 100), 100);
  const remaining = state.budget - totalAmount;

  if (bar) {
    bar.style.width = `${percentage}%`;

    if (totalAmount > state.budget) {
      bar.className = 'h-2 rounded-full transition-all duration-300 bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.6)]';
      if (text) text.innerHTML = `<span class="text-rose-400 font-bold">⚠️ Budget dépassé de ${(totalAmount - state.budget).toFixed(2)} € !</span>`;
    } else if (percentage >= 80) {
      bar.className = 'h-2 rounded-full transition-all duration-300 bg-amber-400';
      if (text) text.innerHTML = `<span class="text-amber-300">Reste ${remaining.toFixed(2)} € sur votre budget de ${state.budget} €</span>`;
    } else {
      bar.className = 'h-2 rounded-full transition-all duration-300 bg-emerald-400';
      if (text) text.innerHTML = `<span class="text-slate-300">Reste ${remaining.toFixed(2)} € sur votre budget de ${state.budget} €</span>`;
    }
  }
}

/* ==================== GESTION DES ONGLETS ==================== */
function switchTab(tabName) {
  state.activeTab = tabName;

  document.querySelectorAll('.tab-content').forEach(tab => tab.classList.add('hidden'));
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.remove('text-blue-400', 'bg-slate-800');
    btn.classList.add('text-slate-400');
  });

  const targetTab = document.getElementById(`tab-${tabName}`);
  const targetBtn = document.getElementById(`nav-${tabName}`);

  if (targetTab) targetTab.classList.remove('hidden');
  if (targetBtn) {
    targetBtn.classList.remove('text-slate-400');
    targetBtn.classList.add('text-blue-400', 'bg-slate-800');
  }

  if (tabName === 'history') loadHistoryUI();
  if (tabName === 'catalog') loadCatalogUI();
}

/* ==================== HISTORIQUE DES COURSES ==================== */
async function loadHistoryUI() {
  const historyList = document.getElementById('history-list');
  if (!historyList) return;

  const history = await getHistory();
  historyList.innerHTML = '';

  if (history.length === 0) {
    historyList.innerHTML = `<div class="text-center py-12 text-slate-400">Aucun historique de courses enregistré pour le moment.</div>`;
    return;
  }

  history.forEach(trip => {
    const dateFormatted = new Date(trip.date).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const card = document.createElement('div');
    card.className = 'bg-slate-800/80 border border-slate-700/60 rounded-xl p-4 mb-3';
    card.innerHTML = `
      <div class="flex justify-between items-start mb-2">
        <div>
          <h4 class="font-bold text-white text-base">${trip.storeName || 'E.Leclerc'}</h4>
          <span class="text-xs text-slate-400">${dateFormatted}</span>
        </div>
        <div class="text-right">
          <div class="text-lg font-black text-emerald-400">${trip.totalAmount.toFixed(2)} €</div>
          <div class="text-xs text-slate-400">${trip.totalCount} articles</div>
        </div>
      </div>
      <div class="mt-3 pt-2.5 border-t border-slate-700/50 flex justify-between items-center text-xs">
        <span class="text-slate-400">${trip.items.length} références différentes</span>
        <button class="btn-toggle-details text-blue-400 underline font-medium">Voir le détail</button>
      </div>
      <div class="trip-items-detail hidden mt-3 pt-2 border-t border-slate-700/40 space-y-1.5 text-xs text-slate-300">
        ${trip.items.map(i => `
          <div class="flex justify-between">
            <span class="truncate pr-2">${i.quantity}x ${escapeHtml(i.name)}</span>
            <span class="font-semibold text-white">${(i.price * i.quantity).toFixed(2)} €</span>
          </div>
        `).join('')}
      </div>
    `;

    card.querySelector('.btn-toggle-details').addEventListener('click', (e) => {
      const detail = card.querySelector('.trip-items-detail');
      detail.classList.toggle('hidden');
      e.target.textContent = detail.classList.contains('hidden') ? 'Voir le détail' : 'Masquer le détail';
    });

    historyList.appendChild(card);
  });
}

/* ==================== CATALOGUE DES PRIX ==================== */
async function loadCatalogUI() {
  const catalogList = document.getElementById('catalog-list');
  if (!catalogList) return;

  const data = await exportAllData();
  const prices = data.prices.filter(p => p.storeId === state.storeId);
  const productsMap = new Map(data.products.map(p => [p.ean, p]));

  catalogList.innerHTML = '';

  if (prices.length === 0) {
    catalogList.innerHTML = `<div class="text-center py-12 text-slate-400">Aucun produit mémorisé pour ${state.storeName}. Scannez vos premiers articles en magasin !</div>`;
    return;
  }

  prices.forEach(p => {
    const prod = productsMap.get(p.ean) || { name: 'Produit ' + p.ean };
    const row = document.createElement('div');
    row.className = 'flex justify-between items-center p-3 bg-slate-800/60 border border-slate-700/50 rounded-xl mb-2 text-sm';
    row.innerHTML = `
      <div class="min-w-0 flex-1 pr-3">
        <div class="font-semibold text-white truncate">${escapeHtml(prod.name)}</div>
        <div class="text-xs text-slate-400 font-mono">${p.ean}</div>
      </div>
      <div class="text-right flex-shrink-0">
        <div class="font-black text-blue-400 text-base">${p.price.toFixed(2)} €</div>
        <div class="text-[10px] text-slate-400">Mis à jour le ${new Date(p.updatedAt).toLocaleDateString('fr-FR')}</div>
      </div>
    `;
    catalogList.appendChild(row);
  });
}

/* ==================== ZOOM / LIGHTBOX DES IMAGES ==================== */
function openImageLightbox(imgUrl, productName) {
  if (!imgUrl) return;
  const modal = document.getElementById('image-lightbox-modal');
  const img = document.getElementById('lightbox-img');
  const name = document.getElementById('lightbox-product-name');

  img.src = imgUrl;
  name.textContent = productName || 'Photo du produit';
  modal.classList.remove('hidden');
}

function closeImageLightbox() {
  const modal = document.getElementById('image-lightbox-modal');
  if (modal) modal.classList.add('hidden');
}

/* ==================== ÉCOUTEURS D'ÉVÉNEMENTS ==================== */
function setupUIEventListeners() {
  // Navigation onglets
  document.getElementById('nav-cart')?.addEventListener('click', () => switchTab('cart'));
  document.getElementById('nav-history')?.addEventListener('click', () => switchTab('history'));
  document.getElementById('nav-catalog')?.addEventListener('click', () => switchTab('catalog'));

  // Boutons Scanner à la demande
  document.getElementById('btn-open-scanner')?.addEventListener('click', openScannerModal);
  document.getElementById('btn-close-scanner')?.addEventListener('click', closeScannerModal);

  // Bouton Torche / Flash
  document.getElementById('btn-torch')?.addEventListener('click', async () => {
    if (scanner) {
      await scanner.toggleTorch();
      const torchIcon = document.getElementById('btn-torch');
      torchIcon.classList.toggle('text-amber-300', scanner.torchOn);
    }
  });

  // Modale de prix
  document.getElementById('btn-modal-cancel')?.addEventListener('click', closePriceModal);
  document.getElementById('btn-modal-confirm')?.addEventListener('click', confirmPriceModal);
  document.getElementById('modal-price-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') confirmPriceModal();
  });

  // Boutons rapides de centimes (+0.50, +1.00, etc.)
  document.querySelectorAll('.btn-quick-add-price').forEach(btn => {
    btn.addEventListener('click', () => {
      const addVal = parseFloat(btn.dataset.val);
      const input = document.getElementById('modal-price-input');
      const current = parseFloat(input.value.replace(',', '.')) || 0;
      input.value = (current + addVal).toFixed(2);
    });
  });

  // Événements Lightbox Zoom Image
  document.getElementById('btn-close-lightbox')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeImageLightbox();
  });
  document.getElementById('image-lightbox-modal')?.addEventListener('click', closeImageLightbox);

  // Zoom sur l'image dans la modale de prix
  document.getElementById('modal-product-img')?.addEventListener('click', (e) => {
    const imgUrl = e.target.dataset.img || e.target.src;
    const name = e.target.dataset.name || 'Produit';
    openImageLightbox(imgUrl, name);
  });

  // Délégation de clic sur les images du panier
  const cartList = document.getElementById('cart-items-list');
  if (cartList) {
    cartList.addEventListener('click', async (e) => {
      const zoomImg = e.target.closest('.product-thumb-zoom');
      if (zoomImg) {
        const imgUrl = zoomImg.dataset.img || zoomImg.src;
        const name = zoomImg.dataset.name || 'Produit';
        openImageLightbox(imgUrl, name);
        return;
      }
      const plusBtn = e.target.closest('.btn-qty-plus');
      const minusBtn = e.target.closest('.btn-qty-minus');
      const removeBtn = e.target.closest('.btn-remove-item');
      const editPriceBtn = e.target.closest('.btn-edit-price');

      if (plusBtn) {
        const id = parseInt(plusBtn.dataset.id, 10);
        const item = state.cart.find(i => i.id === id);
        if (item) {
          await updateCartItemQuantity(id, item.quantity + 1);
          await refreshCartUI();
        }
      } else if (minusBtn) {
        const id = parseInt(minusBtn.dataset.id, 10);
        const item = state.cart.find(i => i.id === id);
        if (item) {
          await updateCartItemQuantity(id, item.quantity - 1);
          await refreshCartUI();
        }
      } else if (removeBtn) {
        const id = parseInt(removeBtn.dataset.id, 10);
        await removeCartItem(id);
        await refreshCartUI();
        showToast('Article supprimé');
      } else if (editPriceBtn) {
        const id = parseInt(editPriceBtn.dataset.id, 10);
        const currentPrice = editPriceBtn.dataset.price;
        const newPrice = prompt('Modifier le prix unitaire (€) :', currentPrice);
        if (newPrice !== null) {
          const parsed = parseFloat(newPrice.replace(',', '.'));
          if (!isNaN(parsed) && parsed >= 0) {
            await updateCartItemPrice(id, parsed);
            const item = state.cart.find(i => i.id === id);
            if (item && item.ean && !item.ean.startsWith('MANUAL_')) {
              await saveStorePrice(state.storeId, item.ean, parsed);
            }
            await refreshCartUI();
            showToast('Prix mis à jour');
          }
        }
      }
    });
  }

  // Ajout manuel d'un produit (fruits/légumes, vrac, boulangerie)
  document.getElementById('btn-manual-add')?.addEventListener('click', async () => {
    const name = prompt('Nom de l’article (ex: Bananes, Baguette...) :', 'Article');
    if (!name) return;
    const priceStr = prompt('Prix total en euros (€) :', '1.00');
    if (!priceStr) return;
    const price = parseFloat(priceStr.replace(',', '.'));
    if (isNaN(price) || price < 0) return;

    await addCartItem({
      name,
      price,
      quantity: 1,
      ean: 'MANUAL_' + Date.now()
    });
    await refreshCartUI();
    showToast(`✅ "${name}" ajouté au panier`);
  });

  // Vider le panier
  document.getElementById('btn-clear-cart')?.addEventListener('click', async () => {
    if (state.cart.length === 0) return;
    if (confirm('Voulez-vous vraiment vider tout le panier ?')) {
      await clearCart();
      await refreshCartUI();
      showToast('Panier vidé');
    }
  });

  // Valider / Enregistrer les courses (Fin des courses)
  document.getElementById('btn-finish-shopping')?.addEventListener('click', async () => {
    if (state.cart.length === 0) {
      showToast('Votre panier est vide');
      return;
    }

    if (confirm(`Enregistrer ces courses (${state.cart.reduce((s,i)=>s+i.quantity,0)} articles) dans votre historique ?`)) {
      await archiveCart(state.storeId, state.storeName, state.budget);
      await refreshCartUI();
      switchTab('history');
      showToast('🎉 Courses enregistrées avec succès !');
    }
  });

  // Budget
  document.getElementById('btn-save-budget')?.addEventListener('click', async () => {
    const input = document.getElementById('budget-input');
    const val = input.value ? parseFloat(input.value) : null;
    state.budget = val;
    await setSetting('budget', val);
    await refreshCartUI();
    showToast(val ? `Budget fixé à ${val} €` : 'Budget désactivé');
  });

  // Export / Sauvegarde des données
  document.getElementById('btn-export-data')?.addEventListener('click', async () => {
    const data = await exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leclerc_prix_backup_${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Sauvegarde téléchargée !');
  });

  // Import de sauvegarde
  document.getElementById('file-import-data')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await importAllData(json);
      await refreshCartUI();
      showToast('Données importées avec succès !');
    } catch (err) {
      alert('Erreur lors de l’importation du fichier');
    }
  });
}

/* ==================== TOAST NOTIFICATION ==================== */
function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('opacity-0', 'pointer-events-none');
  setTimeout(() => {
    toast.classList.add('opacity-0', 'pointer-events-none');
  }, 2200);
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ==================== ENREGISTREMENT DU SERVICE WORKER ==================== */
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .then(reg => console.log('Service Worker enregistré:', reg.scope))
        .catch(err => console.warn('Erreur Service Worker:', err));
    });
  }
}
