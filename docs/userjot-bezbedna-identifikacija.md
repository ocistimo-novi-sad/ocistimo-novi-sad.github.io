# UserJot: bezbedna identifikacija korisnika

Uputstvo za osobu koja ima administratorski pristup UserJot nalogu i Firebase projektima. Ne treba znati programirati. Delovi koje radi developer su posebno označeni.

## Zašto

Kad ulogovan korisnik otvori widget za predloge, sajt javlja UserJot-u ko je to: Firebase ID (uid), email i javno ime. Za sada se to šalje **bez potpisa**. Svako može u konzoli pregledača da pošalje tuđi email ili uid i da glasa ili komentariše u tuđe ime. UserJot to i sam kaže za ovaj način: „Browser-supplied (can be spoofed)“.

Rešenje je **potpisana identifikacija**:

1. Naš server (Firebase funkcija) proveri da je korisnik stvarno ulogovan.
2. Funkcija napravi kratkotrajni token, potpisan tajnim ključem koji zna samo server.
3. UserJot prihvata samo takve tokene.

Bez ključa niko ne može da napravi ispravan token.

## Pre nego što počneš

- **Pristup:** vlasnik ili administrator oba UserJot projekta:

  | Projekat | Tabla | Koristi ga |
  |---|---|---|
  | pravi | kukaimotika.userjot.com | produkcija (kukaimotika.com) |
  | test | kukaimotikatest.userjot.com | staging i lokalni rad |

- **Plan:** stroga provera („Require signed tokens“) postoji samo na planovima **Starter** i **Professional**. Na Free planu je prekidač vidljiv, ali zaključan.
- **Firebase:** pristup sa pravom upisa tajni u oba projekta (vlasnik ili „Secret Manager Admin“):

  | | Firebase projekat |
  |---|---|
  | staging | `project-7fe611ea-b32a-4a6e-85d` |
  | produkcija | `ocistimo-novi-sad` |

Ako nemaš neki od ovih pristupa, prosledi ovo uputstvo osobi koja ga ima.

## Korak 1: pitanje za UserJot podršku

Dokumentacija ne kaže jasno šta nepotpisan identify sme dok stroga provera nije uključena. Vredi pitati pre plaćanja plana:

> Hi! We identify signed-in users with unsigned `uj.identify({ user: { id, email, firstName } })`. While "Require signed tokens" is off, can someone who calls `uj.identify` from the browser console with another person's email or id post, vote or comment as that person's existing UserJot account? Is "Require signed tokens" available on our current plan?

## Korak 2: plan

U UserJot-u proveri koji plan imaju oba projekta. Za strogu proveru treba Starter ili Professional.

Ako plan ostaje Free, idi na odeljak [Ako ostaje Free plan](#ako-ostaje-free-plan).

## Korak 3: tajni ključ (Project secret)

Radi se za **oba** projekta, posebno.

1. U UserJot-u otvori projekat, pa **Settings → MCP & API**.
2. U delu **Secrets** nađi **Project secret** i kopiraj ga.
3. Ključ **ne šalji** mejlom, porukom, u Slack ili GitHub. Ne lepi ga ni u chat sa AI asistentom. Ide samo u Secret Manager (korak 4).

Ako ključ ipak negde procuri, to treba javiti UserJot podršci.

## Korak 4: upis ključa u Firebase Secret Manager

Svaki Firebase projekat dobija ključ svog UserJot projekta:

| Firebase projekat | Ključ iz UserJot projekta |
|---|---|
| staging (`project-7fe611ea-b32a-4a6e-85d`) | **test** (kukaimotikatest) |
| produkcija (`ocistimo-novi-sad`) | **pravi** (kukaimotika) |

Ime tajne je u oba projekta **`USERJOT_SECRET`**, jer pod tim imenom će ga funkcija tražiti.

**Preko Google Cloud konzole (bez terminala):**

1. Otvori https://console.cloud.google.com/security/secret-manager i gore izaberi projekat.
2. **Create secret**.
3. Name: `USERJOT_SECRET`. Secret value: nalepi ključ.
4. **Create secret**.
5. Ponovi za drugi projekat, sa njegovim ključem.

**Ili preko terminala** (Firebase CLI, prijavljen nalog sa pristupom):

```bash
firebase functions:secrets:set USERJOT_SECRET --project project-7fe611ea-b32a-4a6e-85d   # nalepi TEST ključ
firebase functions:secrets:set USERJOT_SECRET --project ocistimo-novi-sad                # nalepi PRAVI ključ
```

Kad je ovo gotovo, javi developeru da su tajne upisane. Sam ključ ne šalji.

## Korak 5 (developer): funkcija i izmena sajta

> **Status: još nije urađeno.** Ovaj korak čeka korake 2–4.

Šta treba napraviti:

- **Funkcija** `functions/`: callable funkcija koja:
  - proveri Firebase prijavu (`request.auth`);
  - pročita javno ime iz profila;
  - vrati JWT potpisan sa `USERJOT_SECRET` (HS256).
- **Polja tokena:**
  - `sub` = uid
  - `iss` = ID UserJot projekta
  - `aud` = `userjot`
  - `iat`, `exp`, sa `exp` najviše 1 sat posle `iat`
  - `email`
  - `firstName` = javno ime
- **Sajt:** [src/services/userjot.ts](../src/services/userjot.ts) na klik na dugme za predloge traži token od funkcije i šalje `uj.identify({ token })` umesto nepotpisanih podataka. Kad token istekne, traži novi.

Detalji su u UserJot uputstvu: https://feedback.userjot.com/help/articles/signed-identity.

Funkcija ide na staging spajanjem u `staging`, a na produkciju spajanjem u `main` (vidi [firebase-deploy.md](firebase-deploy.md)).

## Korak 6: uključivanje stroge provere

> **Redosled je važan.** Ako se stroga provera uključi pre nego što sajt šalje potpisane tokene, UserJot odbija sve ulogovane korisnike. Sajt radi normalno, ali su u widgetu svi anonimni i ne mogu da glasaju ni da komentarišu.

**Prvo test projekat:**

1. Sačekaj da je korak 5 objavljen na stagingu.
2. U **test** UserJot projektu: **Settings → Customer login** → uključi **Automatic login**, pa **Require signed tokens**.
3. Proveri na stagingu (vidi [Provera](#provera)).

**Tek onda pravi projekat:**

1. Sačekaj da je korak 5 objavljen na produkciji (spajanje u `main`).
2. U **pravom** UserJot projektu uključi isto: **Automatic login** i **Require signed tokens**.
3. Ponovi proveru na kukaimotika.com.

## Provera

Na stagingu: otvori https://kukaimotika-staging.vercel.app/?userjot=1, uloguj se i klikni dugme za predloge (💬) u zaglavlju.

1. **Ispravan korisnik:** widget te prepoznaje (javno ime), a možeš da glasaš i komentarišeš.
2. **Pokušaj lažiranja:** otvori konzolu pregledača (F12 → Console) i upiši:

   ```js
   uj.identify({ user: { id: 'lazni-korisnik', email: 'neko.drugi@example.com' } })
   ```

   Sa uključenom strogom proverom poziv mora da padne (`IDENTIFY_FAILED`, u Network kartici HTTP 403). Ako prođe, stroga provera nije uključena.
3. Posle provere obriši test predloge i komentare na test tabli.

## Ako ostaje Free plan

Potpuna zaštita tada nije moguća. Rizik može da se smanji, ali svaka opcija ima cenu:

| Opcija | Šta dobijamo | Šta gubimo |
|---|---|---|
| **Ne slati email**, samo uid i javno ime | Niko ne može da se predstavi tuđim emailom. Uid je dug nasumičan niz koji se teško pogađa. | UserJot ne može da šalje obaveštenja emailom. |
| **Ne identifikovati korisnike** | Nema šta da se lažira. | Svi su anonimni: mogu da pošalju predlog, ali ne mogu da glasaju ni da komentarišu. |

Odluku donosi tim. Izmena u kodu je mala za obe opcije.
