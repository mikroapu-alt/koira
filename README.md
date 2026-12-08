# Koira 🐕 – korttipeli selaimessa

Suomalainen Koira-korttipeli verkossa 3–12 pelaajalle (Musta Maija 3–6). Koirassa voi valita yhden tai kaksi pakkaa; kahdella pakalla samaa korttia ei saa lyödä toisen päälle, suoraa jatketaan normaalisti. Jokainen pelaa omalta laitteeltaan (kone tai puhelin) ja näkee vain omat korttinsa. Puuttuvat pelaajat voi korvata boteilla.

Ulkoisia riippuvuuksia ei ole: tarvitaan vain Node.js 18 tai uudempi.

## Kokeile omalla koneella

```bash
node server.js
```

Avaa selaimessa http://localhost:3000. Saman lähiverkon kaverit pääsevät mukaan osoitteella `http://<koneesi-IP>:3000`.

Pelilogiikan testit ajetaan komennolla `node test.js`.

## Verkkoon kaikkien pelattavaksi (esim. Render, ilmainen)

1. Lataa tämä kansio GitHubiin omaksi repoksesi.
2. Valitse render.com:ssa **New → Web Service** ja yhdistä repo.
3. Asetukset: Build command jätetään tyhjäksi (tai `true`), Start command on `node server.js`.
4. Saat osoitteen, esim. `https://koira-xxxx.onrender.com`. Se on valmis jaettavaksi.

Sama toimii Fly.io:ssa, Railwayssa tai omalla palvelimella. Palvelin kuuntelee porttia, jonka ympäristömuuttuja `PORT` kertoo.

Huomioita:
- Render nukahtaa ilmaisversiossa noin 15 minuutin käyttämättömyyden jälkeen. Herääminen kestää ensimmäisellä kerralla vajaan minuutin.
- Huoneet ja illan pistetilanne ovat palvelimen muistissa, joten ne katoavat, jos palvelin käynnistyy uudelleen.

## Miten pelataan

1. Yksi pelaajista luo huoneen ja lähettää kutsulinkin muille WhatsApp-napilla tai kopioimalla (tai kertoo nelikirjaimisen koodin). Jos peli on avattu osoitteessa localhost, linkkiin tulee automaattisesti koneen lähiverkko-osoite.
2. Muut avaavat linkin ja kirjoittavat nimensä.
3. Vetäjä voi lisätä botteja, kytkeä suorat päälle tai pois ja valita vuoron aikarajan (oletus 15 s; kun aika loppuu, peli tekee siirron pelaajan puolesta). Kun pelaajia on 3–6, peli voi alkaa.
4. Kortti valitaan napauttamalla ja pelataan **Pelaa**-napilla, tai suoraan tuplaklikkauksella. Suoraa pelatessa valitaan useampi kortti (vain tikin aloittajana).
5. Kesken pelin kutsulinkillä liittyvä on katsoja: hän näkee kaikkien kortit ja pääsee mukaan seuraavaan peliin.
6. Jos yhteys katkeaa, saman linkin avaaminen samalla laitteella palauttaa pelaajan omalle paikalleen. Vetäjä voi myös korvata poissa olevan pelaajan botilla ja palauttaa paikan myöhemmin.

## Ääni ja chatti

- Päävalikossa ja aulassa soi musiikki (`public/koira.mp3`). Se häivytetään pois, kun peli alkaa, ja palaa aulaan palatessa. Selaimet sallivat äänen vasta ensimmäisen klikkauksen jälkeen.
- Pelissä on ääniefektit: kortin pelaus, oma vuoro, tikin voitto, nosto, sota, pois pääseminen ja koiran haukku lopussa. Efektit tehdään selaimessa, joten erillisiä äänitiedostoja ei tarvita.
- Oikean yläkulman napeista saa musiikin 🎵 ja efektit 🔊 pois päältä erikseen. Valinta muistetaan.
- 💬-napista aukeaa huoneen chatti, jossa on myös pikaviestit. Lukemattomien viestien määrä näkyy napissa.
- 😀-napista voi lähettää pikareaktion, joka lentää oman naaman yläpuolelle.

## Herjat ja hupi

- Peli herjaa välillä ruudun keskellä: huonoista ja hyvistä kasoista, sodista, riskeerauksista, valttikortista, isoista nostoista, valttilyönneistä, pitkistä suorista, pois pääsemisestä ja koiran kaksintaistelusta. Herjoja tulee harvakseltaan (vähintään noin 20 s välein ja vain osalla kerroista). Tekstit ovat tiedostossa `fx.js`.
- Vetäjä valitsee aulassa herjat: pois, normaalit tai rajut (aikuisille).
- Botit kommentoivat puhekuplissa rotunsa tyyliin.
- Yli 20 s miettivä pelaaja nukahtaa 💤.
- Viime pelin koira saa 🐕-merkin nimensä viereen ja jakaa seuraavan pelin (koiran kosto). Illan tilanteessa näkyy voittoputki 🔥 ja pisin putki.

## Käytetyt säännöt

- Kaikille jaetaan 3 korttia ja loput jäävät pakaksi. Pelattuaan pelaaja nostaa heti uuden kortin pakasta, joten kädessä on aina kolme korttia niin kauan kuin pakkaa riittää.
- **Vaihe 1:** jokainen pelaa yhden kortin, ja maalla ei ole väliä. Isoin kortti vie tikin (ässä on isoin). Kortin voi myös riskeerata suoraan pakasta.
- **Sota:** jos suurin arvo on tasan usealla, nämä pelaajat pelaavat uudet kortit ja isoin vie kaiken. Jos sotaan osallistuvan käsi on tyhjä, hän riskeeraa pakasta.
- **Valtti:** pakan viimeisen kortin saaja pitää sen piilossa, ja kortti kuuluu hänen voitettuihin kortteihinsa.
- **Vaihe 1 päättyy**, kun jonkun kortit loppuvat. Tikki, jossa viimeinen kortti lyötiin, pelataan kuitenkin loppuun (viimeinen erä), ja voittaja vie kasan. Jos viimeinen erä menee tasan eikä jollain tasapelin pelaajalla ole kortteja sotaan, pöydän kortit palautuvat omistajilleen. Kakkosvaiheen käteen tulevat kerätyt kortit sekä kädessä olleet kortit.
- **Vaihe 2:** vaiheessa 1 voitetut kortit ovat uusi käsi, ja valttikortin saajasta seuraava aloittaa. Pöydän kortti lyödään saman maan isommalla tai valtilla, jota saa käyttää aina. Valtti lyödään isommalla valtilla.
- **Valttisuora:** kakkosesta alkavalla valttisuoralla saa aloittaa tikin tai lyödä minkä tahansa muun maan kortin.
- **Suorat** (valinnainen): tikin voi aloittaa saman maan suoralla, joka alkaa aina kakkosesta (esim. 2♥ 3♥ 4♥). Suora lyödään yhdellä kortilla, joka on isompi kuin suoran ylin kortti, tai valtilla.
- Pöydässä olevaa kakkosesta alkavaa suoraa (myös pelkkää kakkosta) saa jatkaa samasta maasta niin pitkälle kuin kortteja riittää, esim. 2♥ 3♥ → 4♥ 5♥ 6♥ tai 2–6 → 7–9. Silloin nostaja nostaa koko suoran kakkosesta alkaen.
- Jos pelaaja ei lyö, hän nostaa tikin ensimmäisen kortin, tai koko suoran, jos tikki alkoi kakkosesta alkavalla suoralla. Muut kortit jäävät pöytään, ja seuraava lyö pöydän päällimmäistä korttia.
- Tikki kaatuu, kun pöydällä on yhtä monta lyöntiä kuin pelaajia. Nostettu lyönti lähtee pöydältä, eikä nosto kaada tikkiä. Pöytään jääneet kortit poistuvat pelistä (kaato), ja kaatanut aloittaa seuraavan tikin. Jos nostot tyhjentävät pöydän, seuraava aloittaa uuden tikin.
- Nostokoira: jos pelaaja ei saanut vaiheessa 1 yhtään korttia, hän ei pääse pois, vaan joutuu nostamaan vuorollaan.
- Korteista eroon päässeet saavat sijat järjestyksessä, ja viimeinen on koira. Pisteet: 1. sija saa pelaajamäärä − 1 pistettä, koira 0.

Jos pelaaja ei voi lyödä, nosto tehdään automaattisesti. 🏳️-napista voi luovuttaa, jolloin tietokone pelaa loppupelin.

Säännöt ovat tiedostossa `game.js`, jos haluat muuttaa jotain.

## Tunnukset ja kaikkien aikojen tilastot

- Etusivulta voi luoda tunnuksen (nimimerkki + 4-numeroinen PIN). Kirjautuneena pelatut pelit tallentuvat tilastoihin; ilman tunnusta voi pelata kuten ennenkin.
- Rekisteröityä nimimerkkiä ei voi käyttää kirjautumatta. Viisi väärää PIN-koodia lukitsee kirjautumisen viideksi minuutiksi.
- 📊 Tilastot -napista näkee omat tilastot, muiden pelaajien tilastot ja ennätyslistat.
- Tallennus: jos ympäristömuuttujat `UPSTASH_REDIS_REST_URL` ja `UPSTASH_REDIS_REST_TOKEN` on asetettu, tiedot tallentuvat Upstash Redis -tietokantaan. Muuten ne tallentuvat tiedostoon `data/store.json` (riittää omalla koneella pelaamiseen).

### Upstashin käyttöönotto (Render)

1. Luo ilmainen tili osoitteessa https://upstash.com ja luo uusi **Redis**-tietokanta (alue esim. eu-central-1 Frankfurt, Free-paketti).
2. Kopioi tietokannan sivulta kohdasta **REST API** arvot `UPSTASH_REDIS_REST_URL` ja `UPSTASH_REDIS_REST_TOKEN`.
3. Lisää ne Renderissä palvelun **Environment**-välilehdelle ympäristömuuttujiksi ja tallenna. Render käynnistää palvelun uudelleen.

## Musta Maija

Samassa palvelussa voi pelata myös Musta Maijaa. Vetäjä valitsee aulassa pelin (🐕 Koira tai 🖤 Musta Maija); huoneet, chatti, botit, tunnukset ja tilastot ovat yhteisiä, mutta tilastot ja illan tilanne pidetään erikseen kummallekin pelille.

- Jokaisella 5 korttia; aina kun kortteja on alle 5 ja pakassa on kortteja, nostetaan viiteen. Pakan alimmainen kortti määrää valtin – pata ei ole koskaan valtti.
- Hyökkääjä lyö yhden tai useamman saman maan kortin vasemmalla istuvalle. Puolustaja kaataa kortteja saman maan isommalla tai valtilla; kaatamatta jääneet hän ottaa käteensä.
- Jos kaikki kaatuivat, puolustaja hyökkää seuraavaksi, muuten vuoro ohittaa hänet.
- Musta Maija (♠Q) ei kaadu eikä kaada mitään, eikä sitä saa lyödä yksin: kaverina pitää olla toinen pata ; jos kädessä on pelkkä Maija, hyökkäysvuoro ohittuu. Pakan loputtua hyökkäyksessä saa olla korkeintaan niin monta korttia kuin puolustajalla on kädessä.
- Korttinsa loppuun pelannut pääsee pois; viimeinen, jolle jää kortteja, on Musta Maija.

Pelilogiikka on tiedostossa `maija.js` (testit: `node test-maija.js`).

