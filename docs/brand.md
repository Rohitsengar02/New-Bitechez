# BiteChez brand and colour theory

BiteChez is a billing and kitchen system for Indian restaurants. It should feel **quick, warm and exact**, like a well-run pass: thermal receipt paper, steel counters, basil and saffron. The app is white-themed. Colour is spent only where it carries meaning.

## The 60 / 30 / 10 rule

| Share | What | Tokens |
|---|---|---|
| 60% | White and warm-white surfaces: page, cards, tiles | `white`, `ink-50`, `ink-100` |
| 30% | Ink: text, icons, hairlines, dividers | `ink-200` to `ink-900` |
| 10% | Brand: basil green, with saffron as the attention colour | `brand-*`, `saffron-*` |

If a screen looks colourful, something is wrong. Most of every screen should be white and ink.

## What each colour means

| Colour | Meaning | Use it for | Never use it for |
|---|---|---|---|
| **Basil green** `brand-600` #0e7f4b | Go, chosen, money in | Primary buttons, the selected tab, today's line on charts, veg dot, "Ready" | Decoration, large backgrounds |
| **Deep basil** `brand-900` #0a4029 | Brand weight | PIN lock screen, guest QR header, dark buttons | Body text |
| **Saffron** `saffron-500` #e8900f / `saffron-600` #a85a00 | Needs attention, not wrong | Occupied tables, "Preparing", low stock warnings, the "select a table" prompt | Icons that are only decorative, stars, category tiles |
| **Red** `rose-600` | A real problem | Overdue KOT, short drawer, out of stock, store paused, non-veg dot | Partner brands (Zomato), categories, emphasis |
| **Ink** `ink-500` to `ink-900` | Everything else | Text, icons, Swiggy/Zomato/Delivery channel markers | — |

Partner brands such as Swiggy and Zomato are shown by name and icon, in ink, not in their own colours.

## Ramps

```
brand   50 #eef8f2  100 #d6efe0  200 #acdec1  300 #78c79c  400 #3fae74
        500 #16955a 600 #0e7f4b  700 #0b6b3f  800 #0a5533  900 #0a4029
saffron 50 #fdf6ea  100 #fae7c6  400 #f2a93b  500 #e8900f  600 #a85a00
ink     50 #f7f7f5  100 #efefec  200 #e3e3df  300 #c9c9c3  400 #9b9b94
        500 #6f6f68 600 #52524c  700 #3c3c37  800 #272724  900 #191917
```

Ink is a warm grey with a slight yellow cast, so white cards sit on it like paper on steel rather than on a cold blue-grey.

## Contrast (on white)

| Pair | Ratio | Passes |
|---|---|---|
| `ink-900` body text | 17.6:1 | AAA |
| `ink-500` muted text | 5.1:1 | AA |
| `brand-600` text and button fill (white label) | 5.1:1 | AA |
| `saffron-600` text | 5.1:1 | AA |
| `ink-400` | 2.8:1 | Placeholders and disabled only |

Do not use `brand-400`, `saffron-400` or `ink-400` for text that must be read.

## Type

- **Sans** for all words. Weights are 400 and 500. 600 only for the wordmark. No bold, no uppercase labels, no letter-spacing tricks.
- **JetBrains Mono** for codes and numbers that people type or check: item codes (`PT`, `CSK`), bill and KOT numbers, keyboard shortcuts, chart axes.
- Figures use tabular numerals so prices line up.

## Signature details

1. **Keycaps.** Shortcuts are shown as small raised keys (`<kbd>`), because the counter runs on the keyboard.
2. **Item codes as marks.** Every dish is marked by its billing short code in mono, on a warm-white tile, with the legal veg / non-veg dot. The mark teaches the shortcut the cashier types. There are no food emoji.
3. **Table drawings.** Tables are drawn top-down with chairs that fill in as guests sit.
4. **The printed bill.** Receipts look like thermal paper: mono, plain, "Thank you, visit again".

## Surfaces and depth

- Cards: white, 1px hairline ring (`ink-900` at 8%), a 1–2px shadow. No gradients, glows or coloured shadows.
- Lift (`--shadow-lift`) only for things that float: menus, modals, the command palette.
- Radius: 10px buttons, 16px cards, full round for pills.

## Motion

- One easing curve: `cubic-bezier(0.22, 1, 0.36, 1)`, 150–250ms.
- Things fade and slide a few pixels. No bounce, wobble or hover lift.
- Looping animation (ping or pulse) only for something that is live right now: the online dot, an overdue KOT, a table being moved.

## Exceptions, on purpose

- The gift card in Marketing keeps its gradient. It is a drawing of a physical card, a "moment", not chrome.

## Checklist for a new screen

- [ ] Is at least 90% of it white and ink?
- [ ] Is there one green primary action, and only one?
- [ ] Is every saffron thing something that needs attention?
- [ ] Is every red thing a real problem?
- [ ] Are codes and numbers in mono with tabular figures?
- [ ] No emoji, gradients, uppercase labels or bold text?
