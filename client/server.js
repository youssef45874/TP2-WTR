// petit serveur qui sert juste les pages html du client
const express = require("express");

const app = express();
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Client sur http://localhost:${PORT}`);
});
