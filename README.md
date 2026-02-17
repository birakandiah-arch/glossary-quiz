# Glossary Quiz Pro (QCM + Saisie libre)

Un **site de quiz pro** (style CultureQuizz) généré à partir d'un fichier Excel de glossary.

## 🎮 Modes de jeu
- **Mode QCM (4 choix)** : tu sélectionnes la bonne réponse parmi 4 propositions.
- **Mode Saisie libre** : tu écris le mot manquant (tolérance accents + option d'accepter la traduction FR).

## ✅ Déploiement GitHub Pages (2 minutes)
1. Crée un repo GitHub et copie ces fichiers dedans.
2. Va dans **Settings → Pages**.
3. Source : `Deploy from a branch`, branch `main`, folder `/ (root)`.
4. Le site sera dispo à l’URL GitHub Pages.

## 🧩 Mettre à jour les questions
Le site lit `data/glossary.json`.

Si tu modifies ton fichier Excel, reconvertis-le en JSON avec le script Python ci-dessous, puis remplace `data/glossary.json`.

### Conversion Excel → JSON
```bash
python build_data.py
```

## 🔧 Lancer en local
Tu peux utiliser n'importe quel serveur statique :
```bash
python -m http.server 8000
```
Puis ouvre `http://localhost:8000`.
