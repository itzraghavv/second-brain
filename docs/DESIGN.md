# Design

How the landing page looks, and why. Read it before changing that page or making another public
one, such as a pricing or changelog page. The app behind the sign-in has its own plain look, set in
`apps/web/src/app/globals.css`, and doesn't follow this file.

A PR that changes the design updates this file too.

## The idea

**The pile.** What you save ends up as a heap of articles, posts, videos and sticky notes, and the
one you want is in there somewhere. The page shows that heap. Pick a half-remembered search, and the
right thing comes out of it, marked at the passage that matched.

The pile is the one loud thing on the page. Everything around it stays quiet.

## What the owner decided

These came from choosing between seven designs. Ask before going against one.

1. **The intro comes first.** The headline, what the app does and the buttons have their own clear
   space, and nothing may cover them unless the visitor drags it there. An earlier version put 13 things over the headline. It was
   rejected as too messy, because visitors would miss the main idea.
2. **It must not look like a generated template.** See "Avoid" below.
3. **Little colour.** The first designs felt like colour variants of each other. When offering
   options, change the structure and the idea, not the palette.
4. **Nothing about where text is sent for embedding.** That belongs in the README, not here.

## Layout

| Part   | What it holds                                                                          |
| ------ | -------------------------------------------------------------------------------------- |
| Header | The name as a black tag on the left, "Code" and "Sign in" on the right                 |
| Hero   | Left: headline, two sentences, two buttons. Right: the pile, with the search bar below |
| Facts  | One heading and six short facts in two columns, with no cards and no icons             |
| Footer | One line: the pile is made up, sign-ups are by invitation, who made it                 |

- Up to 860px wide there is one column, and the pile comes after the buttons. Up to 560px the things
  in the pile are drawn at 80%.
- Text is aligned left. Corners are square, except on the X post, because real ones are round.

## Colour

| Colour           | Value     | Used for                                                     |
| ---------------- | --------- | ------------------------------------------------------------ |
| Ink              | `#111`    | Text, the name tag, the main button, the search bar          |
| Desk             | `#d8d9d9` | Behind the hero                                              |
| Paper            | `#fff`    | Things in the pile, and the page below the hero              |
| Marker           | `#ffe600` | **Only** for what was found or picked, and buttons on hover  |
| Sticky note      | `#fbf3a8` | Notes in the pile                                            |
| Greys in a video | several   | The drawn thumbnail. No other pictures, and no colour photos |

The page looks the same in dark mode.

## Type

| Font          | Used for                                                                      |
| ------------- | ----------------------------------------------------------------------------- |
| Archivo       | Everything on the page itself. The headline is weight 800 at 75% width, tight |
| Gelasio       | Articles in the pile                                                          |
| Reenie Beanie | Handwriting on sticky notes                                                   |

The last two belong to things in the pile and are never used for the page's own text. Fonts load
through `next/font/google`.

## The pile

- Seven things. More than that turns to clutter: to add one, take one out.
- Each looks like what it is: an article, a post, a video, a note or a bookmarks list. They are
  tilted by 3 to 9 degrees and overlap.
- Each can be dragged. On a touch screen, moving up or down still scrolls the page.
- A search straightens and enlarges the thing it finds, marks the passage in yellow, and moves the
  rest to the right edge. "Mess it up again" puts everything back.
- Things only move when the visitor does something, and they jump instead of sliding for people who
  ask for reduced motion.
- The searches have fixed answers. A search should use different words from the passage it finds,
  because that is what the app is good at.

## Words

- Plain and specific, in short sentences: say what happens and which keys to press. Sentence case.
- Only claim what the app does today. No made-up numbers, users, quotes or logos.
- The saves are made up, and the page says so.

## Avoid

- Cream backgrounds with an elegant serif, or near-black with one neon accent
- Rows of identical rounded cards, gradients, soft shadows on everything, icons above headings
- Small labels in capitals above headings, one coloured word in a headline, arrows on buttons
- Numbered sections, unless the order matters
- Sections that fade in while scrolling

## Where it is

| File in `apps/web/src/app/welcome` | Holds                                           |
| ---------------------------------- | ----------------------------------------------- |
| `page.tsx`                         | The words, the fonts and the page's structure   |
| `pile.tsx`                         | The things in the pile, the searches, the moves |
| `welcome.module.css`               | All of the styling. Colours are set at the top  |

`src/proxy.ts` shows the page at `/` to visitors who aren't signed in. `pnpm check:deploy` looks for
the headline, so change `scripts/check-deploy.mjs` along with it.

## Before you finish

Look at the page while signed out, at 360, 390, 768, 1000, 1280 and 1720 pixels wide:

- [ ] Nothing covers the headline, the intro or the buttons, also after each search.
- [ ] The page doesn't scroll sideways.
- [ ] All four searches show the right thing, and its title is in the search bar.
- [ ] Every link and button can be reached with Tab and shows an outline.
