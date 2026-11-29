/**
 * api.js - Service de recherche de produits en ligne (Open Food Facts)
 * & dictionnaire local de secours pour produits courants
 */

import { getProduct, saveProduct } from './db.js';

// Dictionnaire de secours pour les articles les plus fréquents en supermarché français
const COMMON_PRODUCTS = {
  '3274080005003': { name: 'Eau de source Cristaline 1.5L', brand: 'Cristaline', image: 'https://images.openfoodfacts.org/images/products/327/408/000/5003/front_fr.860.400.jpg' },
  '3017620422003': { name: 'Pâte à tartiner Nutella 400g', brand: 'Ferrero', image: 'https://images.openfoodfacts.org/images/products/301/762/042/2003/front_fr.503.400.jpg' },
  '5449000000996': { name: 'Coca-Cola Goût Original 1.5L', brand: 'Coca-Cola', image: 'https://images.openfoodfacts.org/images/products/544/900/000/0996/front_fr.464.400.jpg' },
  '8076809513753': { name: 'Pâtes Coquillettes n°43 500g', brand: 'Barilla', image: 'https://images.openfoodfacts.org/images/products/807/680/951/3753/front_fr.213.400.jpg' },
  '3033490004521': { name: 'Danette Chocolat 4x115g', brand: 'Danone', image: 'https://images.openfoodfacts.org/images/products/303/349/000/4521/front_fr.112.400.jpg' },
  '3228857000166': { name: 'Lait Demi-Écrémé 1L', brand: 'Candia', image: 'https://images.openfoodfacts.org/images/products/322/885/700/0166/front_fr.150.400.jpg' },
  '3046920022606': { name: 'Chocolat Noir Dessert 205g', brand: 'Nestlé Dessert', image: 'https://images.openfoodfacts.org/images/products/304/692/002/2606/front_fr.200.400.jpg' },
  '3564700011554': { name: 'Purée Mousline 4x125g', brand: 'Maggi', image: 'https://images.openfoodfacts.org/images/products/356/470/001/1554/front_fr.114.400.jpg' },
  '3174780000438': { name: 'Café Moulu Carte Noire n°7 250g', brand: 'Carte Noire', image: 'https://images.openfoodfacts.org/images/products/317/478/000/0438/front_fr.164.400.jpg' },
  '3073780770281': { name: 'Beurre Doux Gastronomique 250g', brand: 'Président', image: 'https://images.openfoodfacts.org/images/products/307/378/077/0281/front_fr.120.400.jpg' },
  '3250390003058': { name: 'Oeufs Frais Plein Air x12', brand: 'Marque Repère (Nos Régions)', image: '' }
};

/**
 * Recherche les informations d'un produit par son code EAN
 * 1. Base locale IndexedDB
 * 2. Dictionnaire de secours
 * 3. API Open Food Facts (si en ligne avec timeout 3s)
 */
export async function fetchProductInfo(ean) {
  if (!ean) return null;

  // 1. Vérifier si on l'a déjà en local
  const localProd = await getProduct(ean);
  if (localProd && localProd.name) {
    return localProd;
  }

  // 2. Vérifier dans le dictionnaire de secours
  if (COMMON_PRODUCTS[ean]) {
    const item = {
      ean,
      ...COMMON_PRODUCTS[ean]
    };
    await saveProduct(item);
    return item;
  }

  // 3. Si l'appareil est connecté à Internet, tenter Open Food Facts
  if (navigator.onLine) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500); // 3.5s timeout

      const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${ean}.json`, {
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.status === 1 && data.product) {
          const p = data.product;
          const name = p.product_name_fr || p.product_name || p.generic_name_fr || 'Produit Leclerc';
          const brand = p.brands || '';
          const image = p.image_front_small_url || p.image_front_url || '';

          const product = {
            ean,
            name: `${brand ? brand + ' - ' : ''}${name}`.trim(),
            brand,
            image
          };

          // Sauvegarde locale pour les prochaines fois
          await saveProduct(product);
          return product;
        }
      }
    } catch (err) {
      console.warn('OpenFoodFacts inaccessible ou hors ligne:', err.message);
    }
  }

  // Si non trouvé ou hors-ligne
  return {
    ean,
    name: `Article (${ean.slice(-6)})`,
    brand: '',
    image: ''
  };
}
