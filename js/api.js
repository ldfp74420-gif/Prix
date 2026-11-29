/**
 * api.js - Service de recherche de produits & prix en ligne (Open Food Facts + Open Prices)
 * & dictionnaire local de secours
 */

import { getProduct, saveProduct } from './db.js';

// Dictionnaire de secours avec prix indicatifs pour les produits très fréquents
const COMMON_PRODUCTS = {
  '3274080005003': { name: 'Eau de source Cristaline 1.5L', brand: 'Cristaline', image: 'https://images.openfoodfacts.org/images/products/327/408/000/5003/front_fr.860.400.jpg', price: 0.27 },
  '3017620422003': { name: 'Pâte à tartiner Nutella 400g', brand: 'Ferrero', image: 'https://images.openfoodfacts.org/images/products/301/762/042/2003/front_fr.503.400.jpg', price: 3.19 },
  '5449000000996': { name: 'Coca-Cola Goût Original 1.5L', brand: 'Coca-Cola', image: 'https://images.openfoodfacts.org/images/products/544/900/000/0996/front_fr.464.400.jpg', price: 1.89 },
  '8076809513753': { name: 'Pâtes Coquillettes n°43 500g', brand: 'Barilla', image: 'https://images.openfoodfacts.org/images/products/807/680/951/3753/front_fr.213.400.jpg', price: 1.15 },
  '3033490004521': { name: 'Danette Chocolat 4x115g', brand: 'Danone', image: 'https://images.openfoodfacts.org/images/products/303/349/000/4521/front_fr.112.400.jpg', price: 1.65 },
  '3228857000166': { name: 'Lait Demi-Écrémé 1L', brand: 'Candia', image: 'https://images.openfoodfacts.org/images/products/322/885/700/0166/front_fr.150.400.jpg', price: 1.12 },
  '3046920022606': { name: 'Chocolat Noir Dessert 205g', brand: 'Nestlé Dessert', image: 'https://images.openfoodfacts.org/images/products/304/692/002/2606/front_fr.200.400.jpg', price: 2.15 },
  '3564700011554': { name: 'Purée Mousline 4x125g', brand: 'Maggi', image: 'https://images.openfoodfacts.org/images/products/356/470/001/1554/front_fr.114.400.jpg', price: 2.29 },
  '3174780000438': { name: 'Café Moulu Carte Noire n°7 250g', brand: 'Carte Noire', image: 'https://images.openfoodfacts.org/images/products/317/478/000/0438/front_fr.164.400.jpg', price: 3.45 },
  '3073780770281': { name: 'Beurre Doux Gastronomique 250g', brand: 'Président', image: 'https://images.openfoodfacts.org/images/products/307/378/077/0281/front_fr.120.400.jpg', price: 2.75 },
  '3250390003058': { name: 'Oeufs Plein Air x12', brand: 'Marque Repère', image: '', price: 2.95 }
};

/**
 * Recherche les informations d'un produit ET un prix estimé via Open Prices API
 */
export async function fetchProductInfo(ean) {
  if (!ean) return null;

  // 1. Base locale IndexedDB
  const localProd = await getProduct(ean);
  let product = localProd ? { ...localProd } : null;

  // 2. Dictionnaire de secours
  if (!product && COMMON_PRODUCTS[ean]) {
    product = {
      ean,
      ...COMMON_PRODUCTS[ean]
    };
    await saveProduct(product);
  }

  // 3. Appel Open Food Facts pour le nom et l'image (si non connu en local)
  if (!product && navigator.onLine) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${ean}.json`, {
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.status === 1 && data.product) {
          const p = data.product;
          const name = p.product_name_fr || p.product_name || p.generic_name_fr || 'Produit';
          const brand = p.brands || '';
          const image = p.image_front_small_url || p.image_front_url || '';

          product = {
            ean,
            name: `${brand ? brand + ' - ' : ''}${name}`.trim(),
            brand,
            image
          };
          await saveProduct(product);
        }
      }
    } catch (err) {
      console.warn('Erreur OFF:', err.message);
    }
  }

  // Produit par défaut si non trouvé
  if (!product) {
    product = {
      ean,
      name: `Article (${ean.slice(-6)})`,
      brand: '',
      image: ''
    };
  }

  // 4. RECHERCHE DE PRIX EN LIGNE (Open Prices API)
  product.apiPrice = null;
  product.apiPriceSource = null;

  // Si le dictionnaire commun a un prix
  if (COMMON_PRODUCTS[ean] && COMMON_PRODUCTS[ean].price) {
    product.apiPrice = COMMON_PRODUCTS[ean].price;
    product.apiPriceSource = 'Prix indicatif';
  } else if (navigator.onLine) {
    try {
      const pController = new AbortController();
      const pTimeout = setTimeout(() => pController.abort(), 3000);

      const pRes = await fetch(`https://prices.openfoodfacts.org/api/v1/prices?product_code=${ean}&currency=EUR&order_by=-date&size=3`, {
        signal: pController.signal
      });
      clearTimeout(pTimeout);

      if (pRes.ok) {
        const pData = await pRes.json();
        if (pData && pData.items && pData.items.length > 0) {
          const firstValid = pData.items.find(i => typeof i.price === 'number' && i.price > 0 && i.price < 500);
          if (firstValid) {
            product.apiPrice = parseFloat(firstValid.price.toFixed(2));
            const shop = firstValid.location?.osm_brand || firstValid.location?.osm_name || 'Supermarché';
            product.apiPriceSource = `Prix constaté (${shop})`;
          }
        }
      }
    } catch (err) {
      console.warn('OpenPrices inaccessible:', err.message);
    }
  }

  return product;
}
