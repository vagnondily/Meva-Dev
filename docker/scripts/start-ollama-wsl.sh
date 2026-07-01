#!/usr/bin/env bash
# ─── Démarre Ollama en arrière-plan (à ajouter dans ~/.bashrc) ─
if ! pgrep -x ollama &>/dev/null; then
  nohup ollama serve &>/tmp/ollama.log &
  echo "[MEVA] Ollama démarré (PID $!)"
fi
