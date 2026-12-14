# L'Île des Survivants

Jeu de survie piloté par le chat d'un live TikTok.

## Installation
```
npm install
```

## Lancement
- Simulation : `npm run sim`
- Vrai live : `npm run live -- @pseudo`

Puis ouvrir http://localhost:5173 et capturer la fenêtre dans TikTok LIVE Studio.

Modèles 3D (palmier, rocher, volcan) : regénérés depuis Blender avec
`"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python tools/blender/build_models.py`

Touches en simulation : `C` commentaire, `L` like, `1` / `2` / `3` cadeau petit / moyen / gros, `D` catastrophe.
