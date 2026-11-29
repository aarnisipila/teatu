# Kamerasuunnittelija (Android)

Kameravalvontajärjestelmän suunnittelutyökalu puhelimelle ja tabletille. Sovelluksessa ladataan kiinteistön pohjakuva tai ilmakuva, esimerkiksi karttapalvelun kuvakaappaus, ja sen päälle suunnitellaan kamerat, näkökentät, näköesteet, NVR:t ja kaapeloinnit.

## APK:n lataaminen

1. Avaa repositorion **Actions**-välilehti GitHubissa.
2. Valitse uusin **Build APK** -ajo, jossa on vihreä ✓.
3. Lataa sivun alaosan **Artifacts**-kohdasta `Kamerasuunnittelija-apk`. Lataus on zip-tiedosto, jonka sisällä on `.apk`.
4. Pura zip puhelimessa ja asenna `.apk`. Android kysyy luvan asentaa sovelluksia tuntemattomista lähteistä, ja se pitää sallia.

Työnkulku käynnistyy jokaisesta pushista. Sen voi käynnistää myös käsin: **Actions → Build APK → Run workflow**.

Jokainen käännös allekirjoitetaan samalla kiinteällä avaimella (`keystore/`), joten uuden version voi asentaa vanhan päälle eikä tallennettu suunnitelma katoa.

## Ominaisuudet

- **Taustakuva:** PNG, JPG tai WebP galleriasta tai tiedostoista. Kuvaa voi zoomata kahdella sormella ja siirtää vetämällä.
- **Mittakaava:** napauta kaksi pistettä ja syötä niiden todellinen etäisyys metreinä. Sovellus laskee siitä px/m-suhteen.
- **Kamerat:** Bullet, Dome, PTZ, Panoraama 360° ja lämpökamera. Kameran asetuksia ovat nimi, suunta, HFoV (10–360°), kantama, tunnistusvyöhyke (% kantamasta), resoluutio, teho (W) ja väri. Kameraa kierretään kahvasta, ja kantamaa säädetään vetämällä vinoneliökahvaa. Paneeli näyttää pikselitiheyden ja DORI-luokan.
- **Näköesteet:** seinät ja aidat piirretään moniviivoina, ja suljettu muoto toimii rakennuksena. Näkökenttä lasketaan 2D-raycastingilla, joten seinät ja kulmat katkaisevat sen. Esteiden vaikutuksen saa pois päältä pikakytkimestä.
- **NVR / PoE-kytkin ja kaapelointi:** kaapelireitit ovat murtoviivoja laitteiden välillä. Pituus lasketaan metreinä, ja siihen lisätään varaprosentti (oletus +15 %). Sovellus seuraa myös porttien määrää ja PoE-budjettia.
- **Mittanauha, yhteenveto, tallennus ja vienti:** suunnitelma tallennetaan `.json`-tiedostoon taustakuvineen (base64). Kuvan voi viedä `.png`-tiedostona ja laiteluettelon `.csv`-tiedostona (puolipiste-erotin, toimii Excelissä).
- Lisäksi: automaattitallennus, kumoa ja tee uudelleen, tumma teema ja suomenkielinen käyttöliittymä.

### Myyntiä tukevat ominaisuudet

- **Valvottavat alueet ja katvealueet:** piirrä Alue-työkalulla piha, pysäköintialue tai muu valvottava alue. Sovellus laskee peittoprosentin ja tunnistusvyöhykkeen peiton. Katvealueet näkyvät punaisena, eikä rakennusten sisäpuolta lasketa mukaan.
- **Asennuskorkeus ja kallistus:** kameran alle jäävä katve lasketaan ja piirretään kartalle. Automaattinen kallistus kohdistaa kuvan yläreunan kantaman päähän.
- **"Miltä kuva näyttää" -simulaatio:** henkilö ja rekisterikilpi esitetään kameran todellisella pikselitiheydellä valitulla etäisyydellä (DORI, IEC 62676-4). Lämpökameralle näytetään oma lämpökuvanäkymä.
- **Tallennuslaskuri:** koodekki, kuvanopeus, jatkuva tai liiketallennus ja säilytysaika. Laskuri antaa levytilan tarpeen, levysuosituksen ja saavutettavan tallennusajan.
- **Tarjouslaskelma:** laitteet, tallennuslevy, kaapelit, tarvikkeet, asennustyö, käyttöönotto, matkakulut, lisärivit, alennus ja ALV 25,5 %. Mukana on kotitalousvähennysarvio (2026–27: 40 %, omavastuu 150 €, enintään 2 100 €).
- **Tuotekirjasto ja hinnasto:** omat kamera-, NVR- ja kytkinmallit hintoineen. Ne ovat yhteisiä kaikille projekteille.
- **Asiakas- ja yritystiedot** sekä tarjousnumero, voimassaolo, saateteksti ja tarjousehdot.
- **Asiakkaan allekirjoitus** suoraan näytölle.
- **PDF-tarjous / raportti:** sisältää kansilehden, suunnitelmakuvan, peiton, kameraluettelon, kuvatarkkuusesimerkit, tallennuksen, hinnat, ehdot ja allekirjoituksen. Raportti luodaan Androidin tulostuspalvelulla valitsemalla "Tallenna PDF-muodossa".
- **Esitystila asiakkaalle:** selkeä näkymä selitteineen. Kameraa napauttamalla näkyy kuvan tarkkuus.
- **Jakaminen:** projektin, kuvan, CSV:n ja raportin voi lähettää suoraan sähköpostiin, WhatsAppiin tai Driveen.
- **Merkinnät:** tekstimerkinnät kartalle, esimerkiksi Pääovi tai Autokatos.

## Rakenne

```
.github/workflows/build-apk.yml      GitHub Actions -käännös (JDK 17, Android SDK 35, Gradle 8.14.3)
settings.gradle, build.gradle        Gradle-projekti (Android Gradle Plugin 8.7.3)
gradle.properties
keystore/                            kiinteä allekirjoitusavain tekstimuodossa (base64)
app/build.gradle                     sovellusmoduuli (minSdk 24, targetSdk 35)
app/src/main/AndroidManifest.xml
app/src/main/java/fi/kamerasuunnittelija/MainActivity.java   natiivikuori (WebView, tiedostot, PDF-tulostus, jakaminen)
app/src/main/java/fi/kamerasuunnittelija/ShareProvider.java  tiedostojen jako muille sovelluksille
app/src/main/assets/www/index.html   käyttöliittymä
app/src/main/assets/www/style.css
app/src/main/assets/www/app.js       sovelluslogiikka (piirto, raycasting, peitto, simulaatio, tarjous, raportti)
app/src/main/res/                    ikoni, teema ja tekstit
```

Projekti ei tarvitse ulkoisia kirjastoja, npm:ää eikä Gradle-wrapperin binääritiedostoja.

## Paikallinen kääntäminen

```
gradle assembleDebug
```

Valmis APK syntyy polkuun `app/build/outputs/apk/debug/`.

Selaintestausta varten `app/src/main/assets/www/`-kansion voi tarjoilla millä tahansa HTTP-palvelimella. Tiedostot ladataan tällöin selaimen latauksina.
