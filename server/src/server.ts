import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { Participant } from "./types.js";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/", (_req, res) => {
  res.send("Serveur de sondages OK");
});

const PORT = Number(process.env.PORT) || 4000;
const server = app.listen(PORT, () => {
  console.log(`Serveur sur http://localhost:${PORT}`);
});

const io = new Server(server, {
  cors: { origin: "*" },
});

const participants = new Map<string, Participant>();

io.use((socket, next) => {
  const pseudo = socket.handshake.auth.pseudo;

  if (typeof pseudo !== "string") {
    return next(new Error("Pseudo manquant"));
  }
  if (pseudo.trim() === "") {
    return next(new Error("Le pseudo ne peut pas être vide"));
  }
  for (const p of participants.values()) {
    if (p.pseudo === pseudo.trim()) {
      return next(new Error("Ce pseudo est déjà pris"));
    }
  }
  next();
});

io.on("connection", (socket) => {
  const pseudo: string = socket.handshake.auth.pseudo.trim();
  participants.set(socket.id, { pseudo: pseudo, room: null });
  console.log("Connecté :", pseudo, socket.id);

  socket.on("disconnect", () => {
    console.log("Parti :", pseudo);
    participants.delete(socket.id);
  });
});
