import { io, Socket } from "socket.io-client";
import { SOCKET_URL } from "./api";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    const token = localStorage.getItem("pitchside_token");
    const hasServerUrl = Boolean(SOCKET_URL);
    if (!hasServerUrl) {
      console.error("SOCKET_URL is not configured. Set VITE_API_URL or VITE_SOCKET_URL.");
    }
    socket = io(SOCKET_URL || undefined, {
      auth: token ? { token } : undefined,
      autoConnect: hasServerUrl,
      reconnection: hasServerUrl,
    });
  }
  return socket;
}

export function refreshSocketAuth() {
  if (socket) {
    const token = localStorage.getItem("pitchside_token");
    socket.auth = token ? { token } : {};
    if (SOCKET_URL && socket.connected) {
      socket.disconnect().connect();
    }
  }
}
