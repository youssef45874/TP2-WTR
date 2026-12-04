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

const ROOMS = ["Salle A", "Salle B", "Salle C"];

const participants = new Map<string, Participant>();

type JoinResponse = {
  ok: boolean;
  error?: string;
};

function sendMembers(room: string) {
  const pseudos: string[] = [];
  for (const p of participants.values()) {
    if (p.room === room) {
      pseudos.push(p.pseudo);
    }
  }
  io.to(room).emit("room:members", pseudos);
}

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

  socket.emit("rooms:list", ROOMS);

  socket.on("room:join", (room: string, callback: (res: JoinResponse) => void) => {
    const participant = participants.get(socket.id);
    if (!participant) {
      return;
    }
    if (!ROOMS.includes(room)) {
      return callback({ ok: false, error: "Cette salle n'existe pas" });
    }

    const oldRoom = participant.room;
    participant.room = room;

    if (oldRoom) {
      socket.leave(oldRoom);
      sendMembers(oldRoom);
    }
    socket.join(room);
    sendMembers(room);
    callback({ ok: true });
  });

  socket.on("disconnect", () => {
    console.log("Parti :", pseudo);
    const participant = participants.get(socket.id);
    participants.delete(socket.id);
    if (participant && participant.room) {
      sendMembers(participant.room);
    }
  });
});

const admin = io.of("/admin");

admin.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token || token !== process.env.ADMIN_TOKEN) {
    return next(new Error("Token animateur invalide"));
  }
  next();
});

admin.on("connection", (socket) => {
  console.log("Animateur connecté :", socket.id);
  socket.emit("rooms:list", ROOMS);

  socket.on("disconnect", () => {
    console.log("Animateur parti :", socket.id);
  });
});
