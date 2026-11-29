/**
 * db.js - Gestionnaire de base de données locale IndexedDB
 * Fonctionne 100% hors-ligne dans le magasin
 */

const DB_NAME = 'LeclercScanPrixDB';
const DB_VERSION = 1;

let dbInstance = null;

export async function openDB() {
  if (dbInstance) return dbInstance;

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // 1. Table Produits (EAN, nom, marque, image)
      if (!db.objectStoreNames.contains('products')) {
        db.createObjectStore('products', { keyPath: 'ean' });
      }

      // 2. Table Prix (par magasin et par EAN)
      if (!db.objectStoreNames.contains('prices')) {
        const priceStore = db.createObjectStore('prices', { keyPath: ['storeId', 'ean'] });
        priceStore.createIndex('storeId', 'storeId', { unique: false });
        priceStore.createIndex('ean', 'ean', { unique: false });
      }

      // 3. Table Panier en cours
      if (!db.objectStoreNames.contains('cart')) {
        db.createObjectStore('cart', { keyPath: 'id', autoIncrement: true });
      }

      // 4. Table Historique des tickets de caisse / courses
      if (!db.objectStoreNames.contains('history')) {
        const historyStore = db.createObjectStore('history', { keyPath: 'id', autoIncrement: true });
        historyStore.createIndex('date', 'date', { unique: false });
      }

      // 5. Table Paramètres
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };

    request.onsuccess = (event) => {
      dbInstance = event.target.result;
      resolve(dbInstance);
    };

    request.onerror = (event) => {
      console.error('Erreur ouverture IndexedDB:', event.target.error);
      reject(event.target.error);
    };
  });
}

// Helpers génériques
async function getStore(storeName, mode = 'readonly') {
  const db = await openDB();
  const tx = db.transaction(storeName, mode);
  return tx.objectStore(storeName);
}

/* ==================== GESTION DES PRODUITS ==================== */
export async function getProduct(ean) {
  const store = await getStore('products', 'readonly');
  return new Promise((resolve) => {
    const req = store.get(ean);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}

export async function saveProduct(product) {
  const store = await getStore('products', 'readwrite');
  return new Promise((resolve, reject) => {
    const req = store.put({
      ean: product.ean,
      name: product.name || 'Produit sans nom',
      brand: product.brand || '',
      image: product.image || '',
      updatedAt: new Date().toISOString()
    });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/* ==================== GESTION DES PRIX PAR MAGASIN ==================== */
export async function getStorePrice(storeId, ean) {
  const store = await getStore('prices', 'readonly');
  return new Promise((resolve) => {
    const req = store.get([storeId, ean]);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}

export async function saveStorePrice(storeId, ean, price) {
  const existing = await getStorePrice(storeId, ean);
  const now = new Date().toISOString();
  
  const history = existing && existing.history ? [...existing.history] : [];
  if (existing && existing.price !== undefined) {
    history.push({ price: existing.price, date: existing.updatedAt || now });
  }

  const store = await getStore('prices', 'readwrite');
  return new Promise((resolve, reject) => {
    const req = store.put({
      storeId,
      ean,
      price: parseFloat(price),
      updatedAt: now,
      history: history.slice(-10) // conserve les 10 dernières variations de prix
    });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/* ==================== GESTION DU PANIER ==================== */
export async function getCartItems() {
  const store = await getStore('cart', 'readonly');
  return new Promise((resolve) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}

export async function addCartItem(item) {
  const items = await getCartItems();
  // Vérifie si l'article (même EAN et même prix) existe déjà dans le panier
  const existing = items.find(i => i.ean && i.ean === item.ean && i.price === item.price);

  if (existing) {
    existing.quantity = (existing.quantity || 1) + (item.quantity || 1);
    const store = await getStore('cart', 'readwrite');
    return new Promise((resolve, reject) => {
      const req = store.put(existing);
      req.onsuccess = () => resolve(existing);
      req.onerror = () => reject(req.error);
    });
  } else {
    const store = await getStore('cart', 'readwrite');
    return new Promise((resolve, reject) => {
      const newItem = {
        ean: item.ean || 'MANUAL_' + Date.now(),
        name: item.name || 'Article',
        brand: item.brand || '',
        image: item.image || '',
        price: parseFloat(item.price) || 0,
        quantity: item.quantity || 1,
        addedAt: new Date().toISOString()
      };
      const req = store.add(newItem);
      req.onsuccess = () => resolve({ ...newItem, id: req.result });
      req.onerror = () => reject(req.error);
    });
  }
}

export async function updateCartItemQuantity(id, quantity) {
  const store = await getStore('cart', 'readwrite');
  return new Promise((resolve, reject) => {
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const item = getReq.result;
      if (!item) return resolve(null);
      if (quantity <= 0) {
        const delReq = store.delete(id);
        delReq.onsuccess = () => resolve({ deleted: true, id });
        delReq.onerror = () => reject(delReq.error);
      } else {
        item.quantity = quantity;
        const putReq = store.put(item);
        putReq.onsuccess = () => resolve(item);
        putReq.onerror = () => reject(putReq.error);
      }
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function updateCartItemPrice(id, newPrice) {
  const store = await getStore('cart', 'readwrite');
  return new Promise((resolve, reject) => {
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const item = getReq.result;
      if (!item) return resolve(null);
      item.price = parseFloat(newPrice);
      const putReq = store.put(item);
      putReq.onsuccess = () => resolve(item);
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function removeCartItem(id) {
  const store = await getStore('cart', 'readwrite');
  return new Promise((resolve, reject) => {
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export async function clearCart() {
  const store = await getStore('cart', 'readwrite');
  return new Promise((resolve, reject) => {
    const req = store.clear();
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

/* ==================== HISTORIQUE DES COURSES ==================== */
export async function archiveCart(storeId, storeName, budget = null) {
  const items = await getCartItems();
  if (items.length === 0) return null;

  const totalAmount = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const archiveEntry = {
    date: new Date().toISOString(),
    storeId,
    storeName,
    items,
    totalCount,
    totalAmount: Math.round(totalAmount * 100) / 100,
    budget: budget ? parseFloat(budget) : null
  };

  const historyStore = await getStore('history', 'readwrite');
  await new Promise((resolve, reject) => {
    const req = historyStore.add(archiveEntry);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  // Vider le panier actuel
  await clearCart();
  return archiveEntry;
}

export async function getHistory() {
  const store = await getStore('history', 'readonly');
  return new Promise((resolve) => {
    const req = store.getAll();
    req.onsuccess = () => {
      const list = req.result || [];
      // Plus récents en premier
      list.sort((a, b) => new Date(b.date) - new Date(a.date));
      resolve(list);
    };
    req.onerror = () => resolve([]);
  });
}

/* ==================== PARAMÈTRES ET EXPORT ==================== */
export async function getSetting(key, defaultValue = null) {
  const store = await getStore('settings', 'readonly');
  return new Promise((resolve) => {
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : defaultValue);
    req.onerror = () => resolve(defaultValue);
  });
}

export async function setSetting(key, value) {
  const store = await getStore('settings', 'readwrite');
  return new Promise((resolve, reject) => {
    const req = store.put({ key, value });
    req.onsuccess = () => resolve(value);
    req.onerror = () => reject(req.error);
  });
}

export async function exportAllData() {
  const productsStore = await getStore('products', 'readonly');
  const pricesStore = await getStore('prices', 'readonly');
  const historyStore = await getStore('history', 'readonly');

  const [products, prices, history] = await Promise.all([
    new Promise(r => { const req = productsStore.getAll(); req.onsuccess = () => r(req.result); }),
    new Promise(r => { const req = pricesStore.getAll(); req.onsuccess = () => r(req.result); }),
    new Promise(r => { const req = historyStore.getAll(); req.onsuccess = () => r(req.result); })
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    products,
    prices,
    history
  };
}

export async function importAllData(data) {
  if (!data || !data.version) throw new Error('Format de fichier invalide');

  const pStore = await getStore('products', 'readwrite');
  const prStore = await getStore('prices', 'readwrite');
  const hStore = await getStore('history', 'readwrite');

  if (Array.isArray(data.products)) {
    for (const p of data.products) pStore.put(p);
  }
  if (Array.isArray(data.prices)) {
    for (const pr of data.prices) prStore.put(pr);
  }
  if (Array.isArray(data.history)) {
    for (const h of data.history) hStore.put(h);
  }
  return true;
}
