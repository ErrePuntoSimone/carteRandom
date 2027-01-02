# Minigiochi 🎲

Raccolta di minigiochi da usare con gli amici, pensata per lo smartphone.
La pagina iniziale chiede il tuo nome (una volta sola, resta salvato sul dispositivo) e poi mostra il menu da cui si sceglie il gioco.
Il nome si cambia dalla home o dal link "Cambia nome" dentro ai giochi.

| Gioco | Percorso | Descrizione |
|---|---|---|
| 🃏 **Carte Random** | `/carte/` | Multiplayer: crea una stanza e dai una carta a caso a ogni giocatore |
| ♠️ **Poker** | `/poker/` | Multiplayer: Texas Hold'em completo con le carte nell'app, oppure con le carte vere (turni, dealer, bui, puntate, fiches) |
| 🏆 **Briscola** | `/briscola/` | Multiplayer: briscola con il mazzo napoletano, in 2 o in 4 a coppie |
| 💥 **Rissa** | `/arena/` | Multiplayer d'azione in tempo reale: arena vista dall'alto, tutti contro tutti, anche con bot |
| 🥊 **Spintoni** | `/spintoni/` | Multiplayer d'azione: picchiaduro su piattaforme, butta fuori gli avversari a pugni |
| 🧾 **Scontrino** | `/scontrino/` | Multiplayer: fotografa il conto, ognuno sceglie cosa ha preso e l'app calcola le quote |
| 🪙 **Conta fiches** | `/fiches/` | Conta le fiches di ogni giocatore a poker e calcola chi paga chi |

## Carte Random

Se apri il link di una stanza senza aver inserito il nome, passi prima dalla home e poi torni alla stanza.

1. Una persona crea una stanza e riceve un codice di 5 caratteri (o un link da condividere).
2. Gli amici entrano dal proprio telefono con il codice o il link.
3. Chi ha creato la stanza (host) sceglie il mazzo e preme **Distribuisci**:
   ogni giocatore riceve una carta diversa, visibile solo a lui (tocca la carta per scoprirla).
4. L'host può **ridistribuire** quante volte vuole e **mostrare tutte le carte** a tutti.

Mazzi: carte francesi (52), francesi + Jolly (54), napoletane (40) e **mazzo personalizzato**
(una carta per riga, anche ripetute, es. ruoli per Lupus in Tabula).
Le carte vengono estratte senza ripetizioni, quindi servono almeno tante carte quanti giocatori.

## Poker

Texas Hold'em no-limit. Chi crea il tavolo sceglie la modalità:

- **Carte nell'app:** partita completa. L'app mescola, dà due carte a testa (visibili solo a chi le ha), gira flop, turn
  e river, riconosce le mani e assegna i piatti da sola, compresi quelli laterali e i pareggi. Le proprie
  carte sono coperte a ogni nuova mano: un tocco le mostra (con scritto che mano si ha), un altro le nasconde. Se sono tutti all-in le carte comuni si girano una fase alla volta. Allo showdown si vedono le carte di
  chi è rimasto in gioco; se gli altri passano, chi vince non le mostra. Se qualcuno non risponde, solo l'host può fare
  check o fold al suo posto (nessuno può puntare le fiches di un altro).
  Prima di iniziare (o tra una mano e l'altra) l'host può attivare la **percentuale di vincita**: insieme alle proprie carte
  scoperte ognuno vede quanto è probabile vincere contro chi è ancora in mano. La calcola il telefono simulando 5000 mani
  (`public/poker/odds.js`) senza conoscere le carte altrui; un pareggio vale la sua quota di piatto.
  Per giocare anche **da soli** l'host può aggiungere dei **bot** (`games/poker/bot.js`): vedono solo le proprie carte,
  ricaricano da soli quando finiscono le fiches e si tolgono da "Gestisci", tra una mano e l'altra.
- **Carte vere:** il mazzo è sul tavolo, l'app fa da "banco" e tiene i conti.

Ognuno si siede al tavolo dal proprio telefono con il codice o il link.
La schermata di gioco sta in una videata, senza scorrere: impostazioni, cronologia, dettaglio dell'ultima mano, posti e
"salta le prossime mani" sono nel menu **☰** (come la cronologia della Briscola).
I giocatori sono disegnati intorno a un tavolo da poker (tu sei sempre in basso, gli altri in ordine di gioco),
con il piatto, le carte comuni da girare, le puntate davanti a ognuno e il bottone del dealer.

- **Ordine al tavolo:** prima della partita e tra una mano e l'altra ognuno può spostarsi
  "prima" o "dopo" nel giro (si scambia con il vicino), così l'ordine corrisponde a come siete seduti.
- **Dealer e bui:** il bottone gira da solo a ogni mano, i bui vengono messi in automatico
  (in due giocatori il dealer mette il piccolo buio, come da regolamento).
- **Turni:** l'app dice a chi tocca e, con le carte vere, cosa farne ("gira il flop", "gira il turn"…).
- **Azioni:** fold, check, chiama, punta/rilancia (con scorciatoie min, ½ piatto, piatto, all-in).
  Rispetta il rilancio minimo e gli all-in che non riaprono le puntate.
- **Piatti laterali:** calcolati da soli quando qualcuno è all-in; le puntate non chiamate tornano indietro.
- **Showdown (carte vere):** l'host o il dealer toccano chi ha vinto ogni piatto (anche più di uno per dividerlo).
- **Gestione (host):** fiches iniziali e bui, ordine dei posti, scelta del dealer, correzione degli stack,
  ricariche, giocatori che saltano le mani, rimozione. Con le carte vere l'host o il dealer possono agire per chi ha il telefono scarico.
- **Uscite:** chi esce durante una mano lascia le carte (fold) e viene tolto a fine mano.

## Briscola

Il classico con il mazzo napoletano da 40 carte. Il numero di giocatori è fisso:
chi crea il tavolo sceglie **2 giocatori** oppure **4 a coppie** (i compagni sono uno di fronte all'altro),
e il tavolo non accetta altre persone.

- Tre carte a testa; la carta dopo la distribuzione è la **briscola**, scoperta in fondo al mazzo.
- Si gioca una carta a testa: prende la briscola più alta o, se non ce ne sono, la carta più alta del seme di uscita
  (Asso, Tre, Re, Cavallo, Fante, 7, 6, 5, 4, 2). Chi prende pesca per primo e gioca per primo.
- Le carte sono disegnate in SVG come quelle napoletane vere: monete, coppe, spade e bastoni nodosi, con i simboli
  disposti come sul mazzo e le figure di Fante, Cavallo e Re (`public/briscola/cards.js`). Una stella segna le briscole.
- Per giocare una carta la si tocca due volte (la prima la seleziona), così si evitano errori.
- Ognuno vede solo le proprie carte; la presa resta sul tavolo un attimo prima di essere raccolta.
- **Bot:** l'host può riempire i posti liberi con dei bot (`games/briscola/bot.js`), per giocare da soli o in meno di quattro.
  Vedono solo la propria mano e la presa sul tavolo.
- A fine partita si contano i punti (Asso 11, Tre 10, Re 4, Cavallo 3, Fante 2): vince chi supera 60 su 120.
  Il mazziere ruota a ogni partita e si tiene il conto delle partite vinte.
- In 4, prima di iniziare, con "Gioca prima/dopo" si scelgono le coppie. Chi esce interrompe la partita.

## Rissa

Arena d'azione 2D vista dall'alto, in tempo reale, da 2 a 6 lottatori (persone o bot), tutti contro tutti.
Partite da 2 minuti: vince chi fa più KO, o il primo che ne fa 10.

- **Lottatori originali:** *Folgore* (veloce, raffica di 3 colpi, super: scatto che travolge),
  *Macigno* (resistente, rosa di colpi da vicino, super: onda d'urto) e *Falco* (fragile, colpo lungo, super: dardo perforante).
- **Regole:** 3 colpi che si ricaricano da soli; colpire carica la super; nei cespugli si è invisibili finché non si attacca
  o qualcuno si avvicina; la vita si rigenera se non si subiscono colpi; dopo un KO si rientra in 3 secondi con uno scudo.
- **Controlli:** sul telefono (meglio in orizzontale) joystick a sinistra per muoversi, a destra trascina e lascia per sparare
  (un tocco breve usa la mira automatica) e pulsante SUPER; sul computer WASD, mouse e clic, spazio o tasto destro per la super.
- **Bot:** l'host può aggiungerli per giocare anche in due o da solo.
- **Rete:** il server simula la partita a 20 passi al secondo ed è l'unico a decidere colpi e danni; il telefono prevede subito
  il proprio movimento con lo stesso codice (`public/arena/shared.js`) e mostra gli altri in modo fluido interpolando gli
  aggiornamenti. La partita viaggia su WebSocket (`lib/ws.js`, scritto senza dipendenze), la sala d'attesa sulle stanze comuni.
- **Partita diretta (peer to peer, anche in Spintoni):** ogni partita parte sul server; se il telefono dell'host riesce a
  collegarsi direttamente a **tutti** gli altri (WebRTC, `public/p2p.js`) la simulazione passa a lui e i comandi non fanno più
  il giro dal server. In alto a sinistra si legge "⚡ Diretto" o "☁️ Server". L'host manda al server un salvataggio al secondo:
  se esce, cambia app o un collegamento cade, il server riprende la partita (`lib/realtime.js`) e la porta a termine.
  Non c'è un server TURN: dove il collegamento diretto non riesce si gioca sul server come prima. Per trovare il proprio
  indirizzo si usa il server STUN pubblico di Google, e i telefoni della stanza vedono l'indirizzo IP l'uno dell'altro.
  L'host gioca senza ritardo di rete e, volendo, potrebbe barare: è pensato per partite tra amici.

## Spintoni

Picchiaduro su piattaforme in tempo reale, da 2 a 4 lottatori (persone o bot). L'arena è grande quanto lo schermo:
un'isola galleggiante e tre piattaforme sospese. Lo scopo è buttare fuori dallo schermo gli avversari a pugni.

- **Percentuale di danno:** ogni pugno la fa salire; più è alta, più lontano si vola. Si perde una vita uscendo dai bordi,
  si rientra dall'alto con qualche istante di protezione. Vince l'ultimo che resta (vite da 1 a 5, scelte dall'host).
- **Attacchi:** *pugno* veloce e *forte* lento ma potente, in avanti, verso l'alto o verso il basso (tenendo su o giù).
  In più un salto da terra e due in aria, la discesa dalle piattaforme e la *schivata* che rende intoccabili per un attimo.
- **Pugno forte caricabile:** tenendo premuto Forte il lottatore si carica, fino a un massimo di 2 secondi, poi il colpo
  parte da solo (o al rilascio). Più si carica, più il colpo fa danno (fino al doppio) e lancia lontano (fino a +70%),
  e il passo in avanti si allunga. Con un tocco veloce il colpo parte come prima, senza ritardo. Mentre si carica si
  è fermi a terra e vulnerabili: un colpo ricevuto annulla la carica, la schivata la interrompe. Si vede un alone
  e una barra sopra il lottatore, anche per gli avversari. I bot ogni tanto caricano un po'.
  Dopo un forte caricato si resta **fermi di più**, in proporzione alla carica (fino a 0,7 s a carica piena, `PHYS.chargeRecovery`),
  e quella pausa non si può annullare con un salto.
- **Fluidità dei comandi:** colpendo si fa un **passo in avanti** (poco col pugno veloce, di più col forte, meno verso
  l'alto o in aria) senza mai cadere dall'isola; appena lasciato un bordo si può ancora **saltare da terra** (tolleranza
  di 0,1 s); un salto premuto poco prima di atterrare **parte da solo**; durante il **recupero** di un colpo si può
  **annullare saltando**. Sono nel codice condiviso (`public/spintoni/shared.js`), quindi vale uguale per server e telefono.
- **Lottatori:** *Pepe* (leggerissimo e velocissimo, picchia piano), *Gilda* (equilibrata), *Tonno* (massiccio e lentissimo, picchia durissimo) e *Micio*
  (gatto cavaliere con spada e scudo, solido e preciso).
- **Colore dei dettagli:** nella sala d'attesa ognuno sceglie un colore (o i colori originali) che si applica a pochi
  dettagli del personaggio: polsini dei guantoni, strisce delle scarpe, fibbia, e la bandana di Pepe, la stella e il
  fermacoda di Gilda, la fascia sulla canottiera di Tonno, il mantello di Micio. I bot ne prendono uno a caso.
- **Speciali nascoste e suprema:** tutti i lottatori hanno una **barra** su ognuno dei
  quattro pulsanti (Basico, Potenziato, Schiva, Speciale). Le barre si riempiono col carattere del lottatore (`meter`:
  correre e colpire) e se ne vedono i segni sui pulsanti. **Tocco e tenuto:** un tocco fa la mossa di sempre; tenendo
  premuto oltre 0,35 s (`PHYS.holdSpecial`) con la barra piena parte la speciale di quel pulsante e la barra si svuota
  (il Potenziato tenuto vuole anche il giù). Con **tutte e quattro le barre piene** il tasto **suprema** (I sul computer)
  lancia la suprema e le svuota tutte. I bot le usano: suprema appena possibile con un avversario entro 600 unità,
  proiettili a distanza media (150-600), le altre speciali da vicino, tenendo premuto come un giocatore.
- **Controlli:** sul telefono in orizzontale joystick a sinistra e pulsanti Salta, Basico, Potenziato, Schiva a destra;
  sul computer A/D o frecce, W/↑/spazio per saltare, S/↓ giù, J Basico, K Potenziato, U speciale, L o Maiusc schiva, I suprema.
- **Rete:** come Rissa, il server simula a 30 passi al secondo e decide i colpi; il telefono prevede la propria fisica
  con lo stesso codice (`public/spintoni/shared.js`) e la riallinea a quella del server.

### Personaggi di Spintoni: struttura e speciali

Ogni lottatore è un file in `public/spintoni/chars/<id>.js`, e `chars/index.json` dice quali sono attivi e in che ordine.
Il server li unisce in un solo script (`/spintoni/chars.js`) per il browser e li carica con `require` per la simulazione:
lo stesso codice gira sul server e sul telefono (previsione), quindi tutto ciò che decide il gioco sta in questi file o nel motore.

Un file contiene: `id`, `name`, `color`, `desc`, `stats` (`speed`, `jump`, `weight`, `power`) e `moves`.
Le mosse `light` e `heavy` partono da quelle di base (`MOVES` in `shared.js`) e si possono cambiare in parte; la
`special` è propria di ogni personaggio e parte con il tasto **Speciale** (U sul computer, pulsante giallo sul telefono)
dopo il suo **tempo di ricarica** (`cooldown`). Campi che il motore sa gestire in ogni mossa:

| campo | effetto |
|---|---|
| `startup`, `active`, `recovery` | tempi (s): preparazione, colpo attivo, recupero |
| `dmg`, `base`, `growth`, `boxes` | danno, lancio e zone di colpo (`side`, `up`, `down`; una sola = vale per tutte le direzioni) |
| `chargeable` | si carica tenendo premuto (come il forte) |
| `lunge` | passetto in avanti `{ speed, time }` |
| `motion` | spinte durante la mossa `[{ from, to, vx, vy, edgeStop }]` (scatti, salite); nelle speciali nascoste `edgeStop` ferma al bordo dell'isola anche in aria e a fine scatto in aria si torna alla velocità normale |
| `keepOnLand` | in aria non si interrompe atterrando |
| `armor` | corazza `{ from, to }`: i colpi fanno danno ma non lanciano né interrompono |
| `counter` | parata `{ from, to, dmg, base, growth, ang }`: chi colpisce in quel momento viene respinto |
| `cooldown`, `name`, `desc` | ricarica, nome e descrizione (mostrati nella scelta del lottatore) |
| `anim` | animazione dello sprite da usare (es. `heavy_up`) |
| `recover` | i bot la usano per rientrare dal vuoto |

**Speciali nascoste.** Oltre a `moves`, un personaggio può avere `specials` (`light`, `heavy`, `dodge`, `special`,
`ultimate`, ognuna una mossa con i campi della tabella e in più i seguenti: servono **tutte e cinque**) e `meter: { move, hit }` (quanto la barra
sale correndo e colpendo). Ogni speciale ha `charge`, i punti barra che servono (la suprema non ne ha: vuole tutte e
quattro piene). Campi in più:

| campo | effetto |
|---|---|
| `specials` | le cinque mosse nascoste, vedi sopra |
| `meter` | `{ move, hit }`: carica della barra da movimento e da colpi dati |
| `projectile` | proiettile (o lista di proiettili) `{ at, speed, ang, grav, life, box, dmg, base, growth, kbAng, dx, dy }` creato al tempo `at`; `pierce` attraversa tutti, `returns` a metà vita torna indietro e può colpire di nuovo, `debuff` e `noLaunch` come per le mosse; lancia verso dove vola |
| `buff` | su di sé `{ at, dur, speed, jump, power, weight }`: moltiplicatori per `dur` secondi (un buff nuovo rinnova quello in corso, non si somma) |
| `debuff` | su chi viene colpito `{ dur, speed, jump, power, weight }` (come il buff: rinnova, non si somma) |
| `noLaunch` | colpisce (danno, stati) senza lanciare né interrompere |
| `groundOnly` | la speciale parte solo da terra (tenuta in aria non succede nulla) |
| `noDrift` | durante la mossa non ci si guida a destra e sinistra, neanche in aria |

Kit di **Pepe**: *Pugno di vento* (Basico, proiettile piccolo e veloce), *Palla di fuoco* (Potenziato, proiettile lento
e forte), *Turbo* (Schiva, per 4 s corre il 40% più veloce), *Polverone* (Speciale, nuvola che rallenta chi ci finisce
dentro) e la suprema *Tempesta di fuoco* (cinque palle di fuoco a ventaglio più il Turbo).

Kit di **Gilda** (barre metà correndo, metà colpendo): *Stella cadente* (stella ad arco), *Pugno stellare* (scatto
corazzato), *Scudo di stelle* (per 5 s pesa di più), *Incantesimo* (chi le sta vicino picchia più piano) e la suprema
*Pioggia di stelle* (cinque stelle ad arco e più potenza). Kit di **Micio** (barre soprattutto colpendo):
*Fendente d'aria* (lama che attraversa tutti), *Scudo boomerang* (torna indietro e colpisce di nuovo), *Postura del
cavaliere* (più potenza per 5 s), *Carica di cavalleria* (affondo lunghissimo con corazza) e la suprema *Mille fendenti*
(cinque lame a ventaglio con corazza). Kit di **Tonno** (barre quasi solo colpendo): *Sputo d'acqua* (getto corto che
rallenta), *Tuffo bomba* (salta e ricade schiacciando), *Furia* (più veloce e più forte per 4 s), *Onda* (onda bassa
che spinge tutti) e la suprema *Maremoto* (due onde, una per lato, con corazza).

Speciali attuali: **Pepe** *Turbine* (sale ruotando, ottima per rientrare), **Gilda** *Contrattacco* (para e risponde),
**Micio** *Affondo* (scatto in avanti con la spada), **Tonno** *Carica del toro* (scatto con corazza).
Per un nuovo personaggio: copia un file in `chars/`, aggiungi l'id a `index.json` e mettine gli sprite in `sprites/`
(senza sprite si usa il disegno a codice). Prossimi passi previsti: combo a catena, meccaniche con codice proprio
(agganci) e modalità allenamento con le zone di colpo visibili.

### Mappa di Spintoni (PNG)

Anche la mappa è fatta di immagini, in `public/spintoni/maps/default/`: `sky.png` (cielo, steso su tutto lo schermo), `scenery.png` (sole, nuvole e colline, 2400×1300), `island.png` (isola principale) e `platform.png` (le piattaforme sospese, stirata alla larghezza di ognuna). `map.json` dice dove disegnare ogni immagine nel mondo di gioco (coordinate in unità di gioco, il campo è 1600×900). **Per personalizzare la mappa basta sostituire i PNG** (anche con altre dimensioni, adattando `map.json`). Se un'immagine manca, il gioco ripiega sul disegno a codice. Per rigenerare i PNG originali: `node tools/bake-map.js`.

Attenzione: i PNG sono solo l'aspetto. Le superfici su cui si cammina (isola, piattaforme, spawn, limiti) sono in `STAGE` dentro `public/spintoni/shared.js`: se sposti l'isola o le piattaforme nell'immagine, aggiorna anche lì.

### Grafica di Spintoni (sprite PNG)

I lottatori sono disegnati con immagini PNG (sprite sheet) in `public/spintoni/sprites/`: per ognuno un file `.png`
con tutti i fotogrammi in una griglia e un `.json` che descrive dimensioni, punto d'appoggio dei piedi e animazioni
(fermo, corsa, salto, schivata, colpito e i pugni veloci e forti in avanti, in alto, in basso e in aria).
Se le immagini mancano, il gioco usa il disegno a codice (`public/spintoni/draw.js`).

- **Rigenerarle:** `node tools/bake-spintoni.js` le disegna con `tools/sprites/hd-render.js` (scheletro con gomiti e
  ginocchia calcolati, contorni e ombreggiatura) e le esporta. Serve Playwright; con Pillow i PNG vengono anche ridotti
  (circa 180 KB l'uno).
- **Dettagli colorabili:** accanto a ogni sprite c'è `<personaggio>-mask.png`, con solo i dettagli colorabili in scala
  di grigi (già tagliati dove li coprono braccia o corpo). Il gioco la moltiplica per il colore scelto e la disegna sopra
  il fotogramma, così le ombre restano. Nel disegnatore le zone colorabili sono segnate con `ctx.__acc`.
- **Importare un personaggio disegnato a parte:** `python3 tools/import-sheet.py tools/sprites/micio/map.json`
  - Pepe è stato importato così dallo sheet in `tools/sprites/pepe/` (`prep.py` toglie lo sfondo grigio e crea la sagoma; i dettagli colorabili sono fascia e pantaloncini).
  (è così che è stato aggiunto Micio). Servono uno sprite sheet nella stessa griglia 10×8, anche su sfondo nero, e una
  "sagoma" (personaggio bianco su nero, con i dettagli colorabili in un colore acceso). Nel file di mappa si indica, per
  ogni animazione, quali fotogrammi usare: così l'ordine della griglia di origine può essere qualsiasi. Lo strumento
  rende trasparente lo sfondo, estrae i dettagli colorabili e scrive PNG, maschera e JSON nello schema standard.
  Oltre ai dettagli segnati con un colore acceso nella sagoma, `color_rules` nel file di mappa permette di rendere
  colorabili zone riconosciute dal colore (per Micio, il mantello crema): intervalli di tinta, saturazione e
  luminosità, vincolo di posizione rispetto alla testa e pulizia delle macchie. Richiede Pillow e numpy.
- **Cambiare la grafica:** basta sostituire un `.png` mantenendo lo stesso schema (cella, punto d'appoggio, ordine e
  numero dei fotogrammi del `.json`). Il test `test/spintoni-sprites.test.js` controlla che lo schema sia rispettato.
- **Temporizzazione:** i pugni hanno tre fasi (carica, colpo, recupero) che seguono i tempi del gioco, così il fotogramma
  d'impatto coincide con il momento in cui il colpo va a segno.

## Conto alla rovescia

In Rissa e Spintoni, a inizio partita c'è un conto alla rovescia di **5 secondi** ("5, 4, 3, 2, 1, VIA!"): tutti restano fermi, gli input vengono ignorati e il tempo di gioco non scorre. Il server lo guida (`countdown` nella simulazione) e i client non fanno previsioni mentre dura. Si può cambiare con `SPINTONI_COUNTDOWN` / `ARENA_COUNTDOWN` (secondi, `0` per toglierlo).

## Partite pubbliche

In ogni stanza multiplayer chi l'ha creata può attivare **«Stanza pubblica»**: la partita compare nel riquadro **Partite aperte** del menu e chiunque può entrarci con un tocco, senza codice. Compaiono solo le stanze in cui si può davvero entrare (non piene, non già iniziate per i giochi in tempo reale). Di default le stanze restano private. API: `GET /api/<gioco>/rooms` (elenco), `POST /api/<gioco>/rooms/<codice>/visibility` (`{ public: true|false }`, solo host).

## Scontrino

1. Chi ha lo scontrino crea la stanza e lo fotografa. La foto viene letta **sul telefono** con
   [Tesseract.js](https://github.com/naptha/tesseract.js) e non viene inviata a nessuno; la prima volta si scarica
   il lettore (da jsDelivr), quindi serve la connessione.
2. L'host controlla le voci: la lettura può sbagliare, soprattutto con foto storte o scontrini sbiaditi.
   Può correggerle, aggiungerle e toglierle; se la somma non coincide con il totale stampato compare un avviso.
3. Ognuno entra dal proprio telefono e tocca quello che ha preso. Una voce presa da più persone si divide in parti
   uguali; con **tutti** l'host la divide tra tutta la tavolata (es. coperto).

## Conta fiches

Funziona su un solo dispositivo, senza server: i dati restano salvati nel browser.

- **Impostazioni:** fiches con nome, colore e valore (5 · 10 · 25 · 100 · 500 di default) e cambio del buy-in
  (es. 10 € = 1000 punti).
- **Giocatori:** per ognuno si inseriscono le fiches per colore con i pulsanti − / + o scrivendo il numero,
  e quanti buy-in ha fatto (per i rebuy).
- **Riepilogo:** punti sul tavolo, punti attesi e controllo che i conti tornino.
- **Chi paga chi:** i pagamenti per andare in pari, con il minor numero di passaggi.

## Avvio

Richiede Node.js 18 o superiore, nessuna dipendenza da installare.

```bash
npm start          # http://localhost:3000  (porta configurabile con PORT=8080)
npm test
```

Per giocare con altri sulla stessa rete Wi‑Fi, aprite `http://<IP-del-computer>:3000`.

## Struttura

```
server.js              server principale: menu, file statici, smista /api/<gioco>/...
lib/http.js            utility HTTP condivise
lib/rooms.js           stanze multiplayer riutilizzabili (codici, giocatori, tempo reale)
games/carte/           logica lato server di Carte Random (stanze, mazzi)
games/poker/engine.js  regole del poker (puro, testato a parte)
games/poker/cards.js   mazzo e valutazione delle mani
games/poker/server.js  API del poker sopra lib/rooms.js
games/briscola/        regole (engine.js) e API (server.js) della Briscola
games/arena/           server di Rissa (la simulazione è in public/arena/sim.js)
games/spintoni/        server di Spintoni (la simulazione è in public/spintoni/sim.js)
games/scontrino/       voci e quote dello Scontrino
lib/ws.js              WebSocket minimo per i giochi in tempo reale
lib/realtime.js        ciclo di gioco di Rissa e Spintoni e passaggio della partita tra server e host
public/p2p.js          collegamento diretto tra i telefoni
public/simstate.js     salvataggio dello stato di una partita
public/index.html      menu dei minigiochi
public/common.css      stile condiviso
public/common.js       nome del giocatore ("login") condiviso tra i giochi
public/carte/          interfaccia di Carte Random
public/poker/          interfaccia del Poker
public/briscola/       interfaccia della Briscola
public/arena/          Rissa: codice condiviso, disegno su canvas e interfaccia
public/spintoni/       Spintoni: fisica condivisa, disegno, sprite e interfaccia
tools/                 generatore e importatore degli sprite PNG (solo per sviluppo)
public/scontrino/      Scontrino: lettura della foto e interfaccia
public/fiches/         Conta fiches (solo lato browser)
test/                  test automatici
```

Chi apre un link d'invito (`/<gioco>/r/CODICE`) vede subito un grande pulsante "Entra" con il codice della stanza,
mentre creare una nuova stanza resta un'alternativa discreta: così non si crea una stanza per sbaglio.

Per aggiungere un minigioco: crea `public/<nome>/index.html`, aggiungi la voce al menu in
`public/index.html` e, se serve un server, crea `games/<nome>/server.js` e registralo in `API` dentro `server.js`.
Per un gioco multiplayer conviene usare `lib/rooms.js` (vedi `games/poker/server.js`).

In Carte Random ogni giocatore riceve uno stato personalizzato, quindi le carte degli altri non arrivano mai al suo browser
finché l'host non le rivela. Le stanze sono in memoria: si perdono al riavvio del server e vengono eliminate dopo 6 ore di inattività.

## Pubblicazione su Render

Il repository contiene `render.yaml`: su render.com scegli **New → Blueprint**, seleziona il repository e conferma.
In alternativa, **New → Web Service** con *Start Command* `npm start` e *Health Check Path* `/healthz`.
Il piano gratuito mette l'app in pausa dopo un po' di inattività (il primo caricamento è lento) e le stanze in memoria si perdono al riavvio.
