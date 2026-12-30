# Printed cards

You can print cards of your family's sky, with a code that opens it on a phone.
Use them for a reunion, a wedding or the back of a letter.

![A cream card. The Roosevelts' stars hang over a town at night inside a thin double frame, with the family's name below and a small square code drawn in stars at the bottom right.](../images/print-roosevelt.png)
*The example family's card. The code opens the address printed under it.*

## Make a card

First put your sky on the web, [for everyone](share-static.md) or [behind a
sign-in](share-private.md), so that the code has an address to open. Then:

```sh
kinlight print my-family --url https://sky.example.org
```

The cards are written to a folder named `print` inside your family folder. Each is
there twice: a PDF to print, and a PNG picture to look at first.

The title and the line under it come from your `kinlight.yaml`. If you have [more
than one family](constellations.md), each gets its own card, and its code opens
the sky at that family. To print only one, name it:

```sh
kinlight print my-family --url https://sky.example.org --constellation thorne
```

Kinlight writes the files with a browser: Chrome, Chromium, Edge or Brave. If your
computer has none of these, the command gives you an address for each card instead.
Open it in the browser you do have and choose **Print**, then **Save as PDF**.

## Choose a size

Cards are always wider than they are high. Without `--size` they are A5.

| Size | Measures |
| --- | --- |
| `a5` | 210 × 148 mm |
| `a6` | 148 × 105 mm |
| `half-letter` | 8.5 × 5.5 in, half a US Letter sheet |
| `quarter-letter` | 5.5 × 4.25 in, a quarter of one |
| `postcard` | 6 × 4 in |

You can also give your own measure, and ask for several at once:

```sh
kinlight print my-family --url https://sky.example.org --size postcard --size 7x5in
```

A longer address makes a larger, finer code. If yours is very long, use a larger
card.

## Print at home

Print the PDF at its actual size, not "fit to page". Most home printers leave a
white edge that they cannot reach. The frame and the code are well inside the
card's cream margin, so they are safe. To hide the white edge, print on larger
paper and cut the card out, or print on cream paper.

## Print shops

A shop prints on larger sheets and trims them, so it needs the cream to run past
the edge. That extra is called the *bleed*. Ask the shop how much it wants. An
eighth of an inch or 3 mm is usual:

```sh
kinlight print my-family --url https://sky.example.org --size half-letter --bleed 0.125in
```

Send the file whose name ends in `-bleed.pdf`, and tell the shop the finished
size. Ask for a heavy uncoated or silk stock (paper). High gloss shines back at a
phone's camera.

## Test one first

Before you print many, print one and point a phone's camera at the code. Check
that your sky opens, at the right family. If the code will not read, use a larger
card or a better print setting. The address under the code is there for a phone
that will not scan it.

## Card privacy

A card shows no names but its title. The code holds only the address printed under
it, with the constellation's short id if there is one.

- **[Behind a sign-in](share-private.md)**, a card can be photographed, lost or
  passed on without giving anything away. Whoever scans it still has to be on your
  list.
- **On a public site**, the code is a link like any other. Anyone who has the card
  can open the sky.

To leave the code and the address off, use `--no-code`.
