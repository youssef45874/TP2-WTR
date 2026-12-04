# TP2 WTR - Sondages en direct

Dépôt Git : https://github.com/youssef45874/TP2-WTR


## Lancer le projet

```
docker compose up --build -d
```

Ensuite :

- Page participant : http://localhost:3000
- Page animateur : http://localhost:3000/admin.html

Token de l'animateur : admin123 (on peut le changer en copiant .env.example en .env et en modifiant ADMIN_TOKEN)

Pour arrêter :

```
docker compose down
```
# Note

Jai trouvé un bug:les participants qui rejoignent une salle après le lancement dun sondage ne peuvent pas voter mais je nai pas eu le temps de le corriger