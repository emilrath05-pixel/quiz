# Quizabend

Quizbrett für den Spieleabend: https://quiz-lime-psi-75.vercel.app

- Die ganze Seite steckt in `index.html`, es gibt keinen Build-Schritt.
- Jede Änderung auf `main` geht automatisch live.
- Gespeicherte Bretter liegen im Browser unter `qz-boards` und müssen nach Updates weiter funktionieren.
- Vor dem Arbeiten immer zuerst den neuesten Stand holen (`git pull`), weil mehrere Leute daran arbeiten.
- `api/brett.mjs` schreibt über Vercels AI Gateway Fragen zu einem Thema (höchstens 30 Bretter am Tag).
- `api/bild.mjs` holt Bilder von fremden Links, die der Browser nicht selbst auswerten darf (Rauszoomen, Verpixelt, Farbe treffen). Nur https, öffentliche Adressen, echte Bilder, bis 4 MB.
- Die Host-Seite braucht ein Passwort. Es liegt nur verschlüsselt in der Datenbank (`quiz.logins`), nie hier im Code.
- Mitspieler verbinden sich direkt mit dem Host (PeerJS). Klappt das nach 5 Sekunden nicht (anderes Netz, mobile Daten), läuft es über Supabase Realtime (`umweg` in `index.html`), kostenlos und ohne extra Schlüssel.
