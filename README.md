# screame sound: NAD C338 Steuerung

Web-App fürs iPhone, mit der du den Verstärker NAD C338 komplett steuerst. Die App läuft auf dem iPhone, die Brücke auf einem alten Android-Handy. Beide müssen im selben WLAN sein wie der Verstärker.

Nicht von NAD. NAD ist eine Marke von Lenbrook.

## 1. Verstärker vorbereiten
- Der C338 muss im WLAN oder per Kabel im Netz hängen. WLAN richtest du einmal mit der Google Home App ein (über Chromecast).
- Am besten im Router eine feste IP für den C338 vergeben. Bei der FRITZ!Box: Heimnetz, Netzwerk, Gerät bearbeiten, "Immer die gleiche IPv4-Adresse zuweisen".

## 2. Android-Handy einrichten
1. Termux installieren (am besten aus F-Droid, die Version dort ist aktuell).
2. In Termux eintippen:
   ```
   pkg update
   pkg install nodejs git
   git clone https://github.com/Gamekhinte/nad-c338 ~/nad-c338
   cd ~/nad-c338
   termux-wake-lock
   node server.js
   ```
3. Später auf eine neue Version updaten:
   ```
   cd ~/nad-c338 && git pull
   ```
   Danach die Brücke neu starten (oder das Handy neu starten, wenn Termux:Boot eingerichtet ist).
4. Akku-Sparen für Termux abschalten: Einstellungen, Apps, Termux, Akku, "Nicht eingeschränkt". Sonst schläft die Brücke bei ausgeschaltetem Bildschirm ein.
5. Auch fürs Handy im Router eine feste IP vergeben.
6. Handy am Ladekabel lassen.

### Automatisch starten nach Neustart (empfohlen)
1. Die App Termux:Boot installieren (auch aus F-Droid) und einmal öffnen.
2. In Termux:
   ```
   mkdir -p ~/.termux/boot
   cp ~/nad-c338/termux-boot.sh ~/.termux/boot/nad.sh
   chmod +x ~/.termux/boot/nad.sh
   ```
Ab jetzt startet die Brücke von selbst, auch nach einem Stromausfall. Stürzt sie ab, startet sie nach 5 Sekunden neu.

## 3. iPhone
1. In Safari `http://<IP-des-Android-Handys>:8338` öffnen.
2. Teilen, "Zum Home-Bildschirm". Ab jetzt startet die App wie eine normale App im Vollbild.
3. Beim ersten Start auf "Verstärker suchen" tippen. Die Brücke sucht den C338 im Netz und merkt sich die IP.

## Was die App kann
- Ein und aus, Lautstärke (Schieber, Plus und Minus gedrückt halten), Stumm
- Quelle wählen, Quellen ausblenden, die du nicht brauchst
- Bass EQ, Display-Helligkeit, Auto-Standby, Auto-Sense, Netzwerk-Standby
- Lautstärke-Grenze, damit nicht aus Versehen voll aufgedreht wird (Standard: -10 dB)
- Änderungen am Gerät oder mit der Fernbedienung erscheinen nach etwa 2 Sekunden in der App
- Testseite: Befehle direkt senden und sehen, was der Verstärker antwortet

## Wenn etwas nicht klappt
- **"Brücke nicht erreichbar"**: Läuft Termux noch? Ist das Handy im WLAN? Stimmt die IP?
- **"Verstärker nicht erreichbar"**: Netzwerk-Standby am C338 an? Steuerung läuft über TCP-Port 30001.
- **Eine Quelle schaltet nicht um**: Die Namen der Eingänge sind von NAD nicht offiziell dokumentiert. Auf der Testseite `Main?` senden und schauen, was bei `Main.Source` steht, wenn du am Gerät umschaltest. Dann die Liste `SOURCES` oben in `public/app.js` anpassen.
- Weder Bass- noch Höhenregler noch Balance lassen sich übers Netz steuern. Der C338 kennt per Netz nur Bass EQ an oder aus.

## Testen ohne Verstärker (am PC)
`node dev.js` startet einen simulierten C338 und die Brücke zusammen. Dann `http://localhost:8338` öffnen.
