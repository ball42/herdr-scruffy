# Contributing

Issues welcome; please open an issue before a PR.

```sh
npm test
bash tests/install.test.sh
```

## The gallery picture

`herdr/preview.png` is drawn, not a shot, so it reads at the gallery card's 400 px: Tatooine full size, the headline, the strip's count, one large needs-you card, Endor, Hoth, Coruscant and Bespin framed, and the name with its line. To draw it again (a Mac with node and Pillow):

```sh
python3 -I scripts/demo/preview.py
```

The scenes' pictures, names, colours and number come from the kit itself, and `scripts/demo/preview.json` records them. Adding a scene, or changing one that's shown, fails `tests/preview.test.js` until the picture is drawn again. The agent on the card is made up.

## The README banner

`docs/shots/banner.jpg` is drawn from `scripts/demo/banner.html` (a Mac, for its fonts). The agents on it are made up. To draw it again, open the page in a browser and save the 848 by 380 banner at twice its size, as a JPEG.
