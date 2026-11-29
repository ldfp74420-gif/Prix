# Scan & Prix Leclerc - Application PWA pour Smartphone Android

Application mobile Progressive Web App (PWA) conçue pour vous accompagner en magasin à **E.Leclerc Clermont-Ferrand Le Brézet** :
- **Scan ultra-rapide des codes-barres (EAN-13)** avec la caméra de votre smartphone (support torche/flash et bip sonore).
- **Mode hybride** : identification automatique du nom et photo via catalogue, récupération immédiate du prix mémorisé à Le Brézet, ou saisie rapide en 1 clic s'il s'agit d'un nouveau produit.
- **Cumul du panier en temps réel** : montant total toujours visible, compteur d'articles, ajustement des quantités (+/-).
- **Jauge de budget** : fixez un montant maximal (ex: 60 €) pour surveiller vos dépenses avec code couleur d'alerte.
- **100% Hors-ligne** : fonctionne au fond du magasin grâce au Service Worker et à la base de données locale IndexedDB.
- **Historique et export** : archivez chaque passage en caisse et sauvegardez votre base de prix en JSON.

---

## 📱 Comment installer l'application sur votre smartphone Android ?

Pour utiliser l'appareil photo sur smartphone, les navigateurs exigent une connexion sécurisée (**HTTPS**). Voici les 2 méthodes les plus simples :

### Méthode 1 : Déploiement gratuit en 1 clic (Recommandé & Permanent)
Vous pouvez héberger ces quelques fichiers sur n'importe quel hébergeur gratuit en 1 minute :
* **GitHub Pages** : Créez un dépôt GitHub et activez GitHub Pages (gratuit et sécurisé HTTPS).
* **Vercel / Netlify** : Glissez-déposez le dossier pour obtenir instantanément une adresse en `https://mon-panier-leclerc.vercel.app`.

Une fois sur le site avec Google Chrome sur votre smartphone Android :
1. Cliquez sur les **3 petits points en haut à droite** de Chrome.
2. Appuyez sur **« Installer l'application »** (ou « Ajouter à l'écran d'accueil »).
3. L'icône **Scan & Prix** apparaît sur votre écran de smartphone comme une vraie application du Play Store !

---

### Méthode 2 : Test en local sur votre réseau Wi-Fi
Lancez un serveur local sur votre PC :
```bash
python -m http.server 8080
```
Pour tester la caméra depuis un smartphone sur le Wi-Fi local sans HTTPS :
1. Sur le Chrome de votre smartphone, ouvrez `chrome://flags/#unsafely-treat-insecure-origin-as-treated-as-secure`
2. Ajoutez l'adresse de votre PC (ex: `http://192.168.1.XX:8080`) et activez l'option.
3. Redémarrez Chrome et naviguez vers cette adresse.
