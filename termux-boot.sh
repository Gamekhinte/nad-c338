#!/data/data/com.termux/files/usr/bin/sh
# Startet die NAD-Brücke automatisch, wenn das Handy hochfährt (mit Termux:Boot).
# Kopieren nach: ~/.termux/boot/nad.sh   und   chmod +x ~/.termux/boot/nad.sh
termux-wake-lock
cd ~/nad-c338 || exit 1
while true; do
  node server.js >> ~/nad-c338/bruecke.log 2>&1
  sleep 5
done
