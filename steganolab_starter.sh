
#!/bin/bash

# Configurazione
PORT=8080
PROFILE="$HOME/.config/chrome-steganolab-ai-nvidia"
URL="http://localhost:$PORT/ai-playground.html"

# Individua la root del progetto
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

cd "$PROJECT_DIR" || exit 1

# Avvia il server Python se non è già attivo
if ! curl -fsS "$URL" > /dev/null 2>&1; then
    echo "Avvio del server web locale..."

    nohup python3 -m http.server "$PORT" \
        --bind 127.0.0.1 \
        > /tmp/steganolab-server.log 2>&1 &

    # Attende che il server sia disponibile
    for i in {1..30}; do
        if curl -fsS "$URL" > /dev/null 2>&1; then
            break
        fi
        sleep 0.5
    done
fi

# Verifica che la pagina sia raggiungibile
if ! curl -fsS "$URL" > /dev/null 2>&1; then
    echo "Errore: server web non disponibile."
    exit 1
fi

# Avvia Chrome con il profilo dedicato
DRI_PRIME=1 google-chrome \
    --user-data-dir="$PROFILE" \
    --enable-features=Vulkan \
    --ozone-platform=x11 \
    --new-window \
    "$URL"
