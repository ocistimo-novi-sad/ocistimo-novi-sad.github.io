# Objavljivanje Firebase-a

Staging i produkcija su odvojeni Firebase projekti, svaki sa svojom bazom, Storage-om, funkcijama i ekstenzijom za mejl:

| | Alias u `.firebaserc` | Projekat | Broj projekta | Sajt |
|---|---|---|---|---|
| Staging | `staging` | `project-7fe611ea-b32a-4a6e-85d` | `247888940343` | Vercel |
| Produkcija | `prod` | `ocistimo-novi-sad` | `69675330087` | GitHub Pages |

`.firebaserc` nije u repou (vidi `.gitignore`, primer je [.firebaserc.example](../.firebaserc.example)), pa aliasi `staging` i `prod` važe samo na računaru na kome su upisani. Workflow zato objavljuje po ID-ju projekta. Ako se ID promeni, menja se i u [firebase-deploy.yml](../.github/workflows/firebase-deploy.yml) (`PROJECT_ID`).

## Kako radi

Workflow [firebase-deploy.yml](../.github/workflows/firebase-deploy.yml) pokreće `firebase deploy` i objavljuje sve iz [firebase.json](../firebase.json): Firestore i Storage pravila, Firestore indekse, Cloud Functions i ekstenziju za mejl.

- **Spajanje u `staging`** → objava na staging projekat, ali samo ako PR menja nešto od Firebase-a (`firestore.rules`, `storage.rules`, `firestore.indexes.json`, `functions/`, `extensions/`, `firebase.json`). Vercel objavljuje sajt nezavisno od toga, pa staging sajt može minut-dva da radi sa starim pravilima.
- **Spajanje `staging` → `main`** → [deploy.yml](../.github/workflows/deploy.yml) prvo objavi Firebase na prod, pa tek onda sajt na GitHub Pages. Ako Firebase deploy padne, ni sajt se ne objavljuje.
- **Ručno ponavljanje:** Actions → **Firebase deploy** → **Run workflow**, pa izaberi `staging` ili `prod`. `prod` radi samo sa grane `main`.

Pristup ide preko Workload Identity Federation, bez ključeva. GitHub za svaki deploy dobija kratkotrajni token, a Google ga prihvata samo za ovaj repo i samo za odgovarajući GitHub environment:

| GitHub environment | Dozvoljena grana | Projekat |
|---|---|---|
| `firebase-staging` | `staging` | staging |
| `firebase-prod` | `main` | prod |

Zato workflow sa `staging`-a ne može da dira produkciju, i obrnuto.

### Parametri ekstenzije po projektu

[extensions/firestore-send-email.env](../extensions/firestore-send-email.env) važi za oba projekta. Ono što se razlikuje stoji u fajlu `extensions/firestore-send-email.env.<ID projekta>` i ima prednost nad zajedničkim. Za sada se razlikuje samo putanja do Gmail app password-a u Secret Manager-u (`SMTP_PASSWORD`), jer svaki projekat ima svoju tajnu:

- prod: `projects/69675330087/secrets/ext-firestore-send-email-SMTP_PASSWORD/...` (u zajedničkom fajlu)
- staging: `projects/247888940343/secrets/ext-firestore-send-email-SMTP_PASSWORD/...` (u `firestore-send-email.env.project-7fe611ea-b32a-4a6e-85d`)

Lozinka se nikada ne upisuje u repozitorijum, samo putanja do tajne.

## Jednokratno podešavanje

Radi se jednom za svaki projekat. Treba ti `gcloud` prijavljen nalogom koji je vlasnik projekta i `gh` sa admin pristupom repou.

### 1. Google Cloud: servisni nalog i Workload Identity

Postavi promenljive za projekat koji podešavaš.

Staging:

```sh
PROJECT=project-7fe611ea-b32a-4a6e-85d
NUMBER=247888940343
ENVIRONMENT=firebase-staging
CONDITION="assertion.repository == 'ocistimo-novi-sad/ocistimo-novi-sad.github.io' && assertion.environment == 'firebase-staging'"
```

Produkcija:

```sh
PROJECT=ocistimo-novi-sad
NUMBER=69675330087
ENVIRONMENT=firebase-prod
CONDITION="assertion.repository == 'ocistimo-novi-sad/ocistimo-novi-sad.github.io' && assertion.environment == 'firebase-prod' && assertion.ref == 'refs/heads/main'"
```

Zatim, isto za oba:

```sh
REPO=ocistimo-novi-sad/ocistimo-novi-sad.github.io
SA=github-deploy@$PROJECT.iam.gserviceaccount.com

gcloud services enable iamcredentials.googleapis.com sts.googleapis.com --project $PROJECT

# Servisni nalog sa kojim GitHub objavljuje
gcloud iam service-accounts create github-deploy --project $PROJECT \
  --display-name "GitHub Actions: firebase deploy"

for role in roles/firebase.admin roles/cloudfunctions.developer roles/iam.serviceAccountUser \
            roles/secretmanager.admin roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding $PROJECT --member "serviceAccount:$SA" --role $role --condition None
done

# Pool i provider za GitHub
gcloud iam workload-identity-pools create github --project $PROJECT --location global \
  --display-name "GitHub Actions"

gcloud iam workload-identity-pools providers create-oidc github-actions --project $PROJECT \
  --location global --workload-identity-pool github \
  --display-name "GitHub Actions" \
  --issuer-uri "https://token.actions.githubusercontent.com" \
  --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.environment=assertion.environment,attribute.ref=assertion.ref" \
  --attribute-condition "$CONDITION"

# Samo ovaj repo sme da koristi servisni nalog
gcloud iam service-accounts add-iam-policy-binding $SA --project $PROJECT \
  --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"
```

Uloge servisnog naloga:

| Uloga | Zašto |
|---|---|
| `roles/firebase.admin` | pravila, indeksi, ekstenzije |
| `roles/cloudfunctions.developer` | objava Cloud Functions |
| `roles/iam.serviceAccountUser` | funkcije i ekstenzija rade pod svojim servisnim nalozima |
| `roles/secretmanager.admin` | CLI daje ekstenziji pristup tajni sa lozinkom |
| `roles/serviceusage.serviceUsageConsumer` | CLI proverava da li su potrebni API-ji uključeni |

Ako deploy padne sa `Permission '…' denied`, dodaj ulogu koja nosi tu dozvolu i dopuni ovu tabelu.

### 2. GitHub: environment i promenljive

```sh
BRANCH=staging   # za firebase-prod: BRANCH=main

gh api -X PUT repos/$REPO/environments/$ENVIRONMENT \
  -F "deployment_branch_policy[protected_branches]=false" \
  -F "deployment_branch_policy[custom_branch_policies]=true"
gh api -X POST repos/$REPO/environments/$ENVIRONMENT/deployment-branch-policies -f name=$BRANCH -f type=branch

gh variable set GCP_WIF_PROVIDER --repo $REPO --env $ENVIRONMENT \
  --body "projects/$NUMBER/locations/global/workloadIdentityPools/github/providers/github-actions"
gh variable set GCP_DEPLOY_SA --repo $REPO --env $ENVIRONMENT --body "$SA"
```

Ovo su promenljive, ne tajne: bez Workload Identity uslova iz koraka 1 ne vrede ništa.

### 3. Provera

Actions → **Firebase deploy** → **Run workflow** → `staging`. Za `prod` workflow pokreni sa grane `main`.

## Google prijava preko našeg domena (produkcija)

Produkcija je na **kukaimotika.com**: custom domen na GitHub Pages, ispred kog je Cloudflare. `ocistimo-novi-sad.github.io` preusmerava (301) na kukaimotika.com.

Pri Google prijavi Firebase otvara pomoćnu stranicu na `authDomain`. Ako je to `ocistimo-novi-sad.firebaseapp.com`, a sajt je na `kukaimotika.com`, pregledači sa odvojenom memorijom za druge domene (Safari, novije verzije Chrome-a i Firefox-a) mogu da izgube stanje prijave pri preusmeravanju. Korisnik onda vidi „missing initial state“ (#206).

Zato [deploy.yml](../.github/workflows/deploy.yml), u koraku „Add Firebase Auth helper pages“, pri svakom deploy-u preuzima Firebase-ove pomoćne stranice u `dist/__/auth/` i pravi `dist/__/firebase/init.json`. Stranice su iste za svaki projekat i ne čuvaju se u repou. Koriste se tek kada je `VITE_FIREBASE_AUTH_DOMAIN` = `kukaimotika.com`. Do tada samo stoje na sajtu.

`authDomain` mora biti domen na kome je korisnik, dakle `kukaimotika.com`, a ne `ocistimo-novi-sad.github.io`. Zahtev ka github.io bi se preusmerio na kukaimotika.com, pa bi pomoćna stranica bila na drugom domenu od onog koji SDK očekuje.

Staging (Vercel) i `npm run dev` ostaju na `project-7fe611ea-b32a-4a6e-85d.firebaseapp.com`.

### Uključivanje (jednom, ovim redom)

1. **HTTPS obavezan.** Za pregledač su `http://kukaimotika.com` i `https://kukaimotika.com` različiti domeni, a SDK pomoćnu stranicu uvek otvara preko `https://`. Zato posetioci na http-u ne bi imali koristi od ove izmene.
   - Cloudflare → kukaimotika.com → SSL/TLS → Edge Certificates → uključi **Always Use HTTPS**.
   - U GitHub Pages podešavanjima ne uključuj „Enforce HTTPS“ dok je Cloudflare SSL režim „Flexible“, jer to pravi beskonačno preusmeravanje.
   - Provera: `curl -sI http://kukaimotika.com/` → `301` na `https://kukaimotika.com/`.
2. Deploy sa koracima iz #206 je na produkciji. Provera:
   ```sh
   curl -sI https://kukaimotika.com/__/auth/handler   # 200, content-type: text/html
   curl -sI https://kukaimotika.com/__/auth/iframe    # 200, content-type: text/html
   curl -s  https://kukaimotika.com/__/auth/handler | grep fireauth.oauthhelper
   curl -s  https://kukaimotika.com/__/firebase/init.json
   ```
   Treći red proverava da Cloudflare ne menja stranicu. Ako ne vrati ništa, isključi Rocket Loader za sajt (Speed → Optimization).
3. Google Cloud konzola, projekat `ocistimo-novi-sad` → APIs & Services → Credentials → „Web client (auto created by Google Service)“:
   - **Authorized redirect URIs:** dodaj `https://kukaimotika.com/__/auth/handler`. Postojeći `https://ocistimo-novi-sad.firebaseapp.com/__/auth/handler` ostaje, zbog vraćanja na staro.
   - **Authorized JavaScript origins:** dodaj `https://kukaimotika.com`, ako ga nema.
4. Firebase konzola → Authentication → Settings → **Authorized domains:** treba da sadrži `kukaimotika.com`.
5. GitHub → Settings → Secrets and variables → Actions → Variables: `VITE_FIREBASE_AUTH_DOMAIN` = `kukaimotika.com`.
6. Actions → **Deploy to GitHub Pages** → **Run workflow** (grana `main`), jer se varijabla ugrađuje u build.

Ako se korak 5 uradi pre koraka 2–4, prijava na produkciji prestaje da radi svima.

### Vraćanje na staro

`VITE_FIREBASE_AUTH_DOMAIN` = `ocistimo-novi-sad.firebaseapp.com`, pa ponovo **Run workflow**. Pomoćne stranice mogu da ostanu na sajtu.

## Ručno objavljivanje (rezerva)

Ako GitHub Actions ne radi, isto se objavljuje lokalno:

```sh
npm --prefix functions ci
firebase deploy --project staging --non-interactive   # ili --project prod
```

Pri prvom objavljivanju ekstenzije na novom projektu Firebase CLI traži Gmail app password i čuva ga u Secret Manager-u. Posle toga dodaj `extensions/firestore-send-email.env.<ID projekta>` sa putanjom do te tajne (vidi [Parametri ekstenzije po projektu](#parametri-ekstenzije-po-projektu)).
