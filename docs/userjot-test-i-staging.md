# UserJot: testiranje lokalno i na stagingu

Kako se testira widget za predloge (UserJot) bez upisivanja u pravu tablu.

## Dve table

| | Tabla | ID projekta | Gde se koristi |
|---|---|---|---|
| **Prava** | https://kukaimotika.userjot.com | `cmx4xses5006y0lp6i7gvd526` | samo produkcija (kukaimotika.com) |
| **Test** | https://kukaimotikatest.userjot.com | `cmx6ev4h702850kod9vnkrehx` | lokalni rad i staging |

ID-jevi su javni, jer ih svaki posetilac vidi u kodu stranice. Tajni ključ za potpisivanje je nešto drugo i nikad nije u repou (vidi [userjot-bezbedna-identifikacija.md](userjot-bezbedna-identifikacija.md)).

## Šta se gde dešava

| | Linkovi „Predlozi / Plan razvoja / Novosti“ | Dugme za predloge (💬) i widget |
|---|---|---|
| **Produkcija** | prava tabla | uvek vidljivo, widget se učitava na prvi klik |
| **Staging** (Vercel) | test tabla | samo uz `?userjot=1`, piše na test tablu |
| **Lokalno** (`npm run dev`, `npm run preview`) | test tabla | samo uz `?userjot=1`, piše na test tablu |

- **„Pomoć“** svuda vodi na pravi centar za pomoć (kukaimotika.userjot.com/help). Test tabla nema centar za pomoć, a uputstva se samo čitaju.
- **Šta je produkcija:** samo sajt koji napravi [deploy.yml](../.github/workflows/deploy.yml) (spajanje u `main`), jer jedino on postavlja `VITE_USERJOT_PROJECT`. Dev server i `localhost` se nikad ne računaju kao produkcija, čak i kad je ta promenljiva postavljena.
- **Na Vercel-u** ne treba ništa podešavati.

## Uključivanje widgeta za test

| Adresa | Šta radi |
|---|---|
| `…/?userjot=1` | uključuje test režim |
| `…/?userjot=0` | isključuje ga |

- Test režim važi do zatvaranja kartice, i posle osvežavanja ili kad parametar nestane iz adrese.
- Kad je uključen, u konzoli pregledača (F12 → Console) piše: `[UserJot] Test mode: the widget writes to kukaimotikatest.userjot.com.`
- Na produkciji parametar ne radi ništa. Sajt ne može da se prebaci na test tablu.

### Staging

Otvori https://kukaimotika-staging.vercel.app/?userjot=1

Staging ima pravu prijavu preko Google-a (staging Firebase), pa se tu može testirati i prepoznavanje ulogovanog korisnika.

### Lokalno

```bash
npm run dev
```

Pa otvori adresu koju Vite ispiše, sa `?userjot=1` (npr. http://localhost:5173/?userjot=1).

- **Bez `.env.staging.local`** aplikacija radi u demo režimu. Widget se otvara, ali niko nije ulogovan, pa predlozi idu kao anonimni.
- **Za prijavu** treba `.env.staging.local` sa staging Firebase vrednostima (vidi [.env.staging.example](../.env.staging.example)).

## Šta proveriti

1. **Bez parametra ništa se ne učitava.**
   - Otvori sajt bez `?userjot=1`, pa u DevTools → Network filtriraj `userjot` i `jotlens`. Ne sme biti nijednog zahteva.
   - Dugme 💬 se ne vidi u zaglavlju.
2. **Sa `?userjot=1` dugme se vidi.**
   - Dugme 💬 je pored „O projektu“.
   - Do klika i dalje nema zahteva ka UserJot-u.
3. **Klik otvara widget.**
   - Prvi put posle kratkog učitavanja.
   - U Network-u se tada pojavljuju zahtevi ka `cdn.userjot.com` i `widget.userjot.com`.
4. **Ulogovan korisnik je prepoznat.**
   - Widget prikazuje javno ime iz aplikacije, ne Google ime.
   - Može da glasa i komentariše.
5. **Odjava:** posle odjave u aplikaciji widget više ne zna ko si.
6. **Predlog stiže na test tablu.** Pošalji predlog, pa proveri da je na https://kukaimotikatest.userjot.com/feedback, a **ne** na pravoj tabli.
7. **Linkovi vode na test tablu.**
   - Na računaru: ispod liste u levom panelu.
   - Na telefonu: „O projektu“ → „Imaš ideju ili pitanje?“.
   - „Predlozi“, „Plan razvoja“ i „Novosti“ otvaraju **kukaimotikatest**.userjot.com; „Pomoć“ otvara pravi centar za pomoć.
8. **Blokirana skripta.** Sa blokatorom reklama koji blokira UserJot, klik na 💬 prikazuje poruku „Predlozi trenutno ne mogu da se otvore…“, a ostatak sajta radi.

## Posle testiranja

- Obriši test predloge, glasove i komentare na test tabli.
- Ugasi test režim (`?userjot=0`) ili zatvori karticu.

## Gde je šta u kodu

| Fajl | Šta je tu |
|---|---|
| [src/config.ts](../src/config.ts) | `USERJOT_LIVE` (da li je ovo produkcija) i adrese obe table |
| [src/services/userjot.ts](../src/services/userjot.ts) | učitavanje widgeta na klik, test režim (`?userjot=1`), identifikacija korisnika |
| [src/components/Header.tsx](../src/components/Header.tsx) | dugme za predloge |
| [src/components/FeedbackLinks.tsx](../src/components/FeedbackLinks.tsx), [InfoDialog.tsx](../src/components/modals/InfoDialog.tsx) | linkovi na računaru i telefonu |
| [.github/workflows/deploy.yml](../.github/workflows/deploy.yml) | `VITE_USERJOT_PROJECT`, ID prave table, samo za produkciju |
