import { io, Socket } from "socket.io-client";
import { SOCKET_URL } from "./api";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    const token = localStorage.getItem("pitchside_token");
    socket = io(SOCKET_URL, {
      auth: token ? { token } : undefined,
      autoConnect: true,
      reconnection: true,
    });
  }
  return socket;
}

export function refreshSocketAuth() {
  if (socket) {
    const token = localStorage.getItem("pitchside_token");
    socket.auth = token ? { token } : {};
    if (socket.connected) {
      socket.disconnect().connect();
    }
  }
}
