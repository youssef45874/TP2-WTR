import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { Participant, Poll, Vote } from "./types.js";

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

const admin = io.of("/admin");

const ROOMS = ["Salle A", "Salle B", "Salle C"];

const participants = new Map<string, Participant>();
const polls: Poll[] = [];
const votes: Vote[] = [];
const votedSockets = new Set<string>();
let nextPollId = 1;

type JoinResponse = {
  ok: boolean;
  error?: string;
};

type Results = Record<string, number>;

function getResults(poll: Poll): Results {
  const results: Results = {};
  for (const choice of poll.choices) {
    results[choice] = 0;
  }
  for (const v of votes) {
    if (v.pollId === poll.id) {
      results[v.choice]++;
    }
  }
  return results;
}

function findOpenPoll(room: string) {
  return polls.find((p) => p.room === room && p.open);
}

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

  socket.on("poll:vote", (data: { pollId: number; choice: string }, callback: (res: JoinResponse) => void) => {
    const participant = participants.get(socket.id);
    const poll = polls.find((p) => p.id === data.pollId);
    if (!participant || !poll) {
      return callback({ ok: false, error: "Sondage introuvable" });
    }
    if (!poll.open) {
      return callback({ ok: false, error: "Le sondage est clos" });
    }
    if (!poll.choices.includes(data.choice)) {
      return callback({ ok: false, error: "Choix inconnu" });
    }
    if (votedSockets.has(poll.id + "-" + socket.id)) {
      return callback({ ok: false, error: "Tu as déjà voté" });
    }

    votedSockets.add(poll.id + "-" + socket.id);
    votes.push({ pollId: poll.id, pseudo: participant.pseudo, choice: data.choice });
    callback({ ok: true });

    const results = getResults(poll);
    io.emit("poll:results", { pollId: poll.id, results: results });
    admin.emit("poll:results", { pollId: poll.id, room: poll.room, question: poll.question, results: results });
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

  socket.on("poll:open", (data: { room: string; question: string; choices: string[] }, callback: (res: JoinResponse) => void) => {
    if (!ROOMS.includes(data.room)) {
      return callback({ ok: false, error: "Cette salle n'existe pas" });
    }
    if (!data.question || data.question.trim() === "") {
      return callback({ ok: false, error: "La question est vide" });
    }
    if (findOpenPoll(data.room)) {
      return callback({ ok: false, error: "Un sondage est déjà ouvert dans cette salle" });
    }

    const poll: Poll = {
      id: nextPollId++,
      room: data.room,
      question: data.question,
      choices: data.choices,
      open: true,
    };
    polls.push(poll);

    io.to(poll.room).emit("poll:new", { poll: poll, results: getResults(poll) });
    callback({ ok: true });
  });

  socket.on("poll:close", (room: string, callback: (res: JoinResponse) => void) => {
    const poll = findOpenPoll(room);
    if (!poll) {
      return callback({ ok: false, error: "Aucun sondage ouvert dans cette salle" });
    }
    poll.open = false;

    const results = getResults(poll);
    io.to(poll.room).emit("poll:closed", { pollId: poll.id, results: results });
    admin.emit("poll:results", { pollId: poll.id, room: poll.room, question: poll.question, results: results });
    callback({ ok: true });
  });

  socket.on("disconnect", () => {
    console.log("Animateur parti :", socket.id);
  });
});
