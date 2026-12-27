# My Wheels: setup (about 20 minutes, best done on a computer)

## 1. Keep the Drive folder private
Drive folder > Share > General access > **Restricted**. The app does not need the folder shared.

## 2. Get a Gemini key
Go to https://aistudio.google.com/apikey and create an API key. Keep it private.

## 3. Create the script
1. Go to https://script.google.com > **New project**, signed in to the account that owns the folder.
2. Replace everything in `Code.gs` with the `Code.gs` from the zip. Save.
3. **Project Settings > Script properties**, add:
   - `SECRET`: a long password you make up
   - `GEMINI_KEY`: the key from step 2
4. In the editor choose `authorize` > **Run**, and allow access. Google warns that the app is unverified because it is your own script (Advanced > Go to project).
5. Choose `testImport` > **Run**. The log should show "HTTP 200, cars found:" with a number above 0.
6. **Deploy > New deployment > Web app.** Execute as **Me**, who has access **Anyone**. Copy the URL ending in `/exec`.
   "Anyone" lets the app reach the script; every request still needs your SECRET.

## 4. Put the app online
1. On https://github.com create a **public** repository, for example `my-wheels`.
2. Upload `index.html`, `app.js`, `sw.js`, `manifest.webmanifest`, `icon.png`. (Do not upload Code.gs.)
3. **Settings > Pages > Deploy from a branch > main / root.**
4. After a minute your link is `https://YOUR-NAME.github.io/my-wheels/`.

## 5. Install on the iPhone
1. Open the link in Safari > Share > **Add to Home Screen**.
2. Open it from the icon > **Settings** tab > paste the `/exec` URL and SECRET > **Save settings**.
3. Wait for "Case lists updated".

## Using it
- **Add** > Take photo > check the details > Save.
- For carded cars, a sharp photo of the side with the barcode gives the best result.
- For your existing 150 cars, just add them one by one; only real matches go to Duplicates.
- Run **Update case lists** when a new case comes out.
- After changing Code.gs: Deploy > Manage deployments > Edit > **New version** (the URL stays the same).

## Limits of this first version
- Case lists come from 164custom mainline, 2021-2027. Other cars: type the details.
- Orange Track Diecast and Hot Wheels Wiki are not connected yet.
- Editing a car's name does not rename its photo in Drive.
