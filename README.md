# Next Song Finder

Build a polished, responsive music discovery website that finds songs similar to one a user enters. The product should feel familiar to people who use modern music streaming apps, with a dark, vibrant interface and green accents, while using original branding, layouts, icons, and copy. Do not use Spotify’s logo, name, exact UI, or proprietary assets.

PRODUCT CONCEPT

Users enter a song title, artist, or both. The app returns a ranked list of similar songs and explains why each one matches. Similarity is broken into separate percentage scores, such as vocal similarity, instrumentation, genre, mood, tempo, and production style. Users can adjust which qualities matter most, filter results, and discover less well-known artists.

Use “SongMatch” as a temporary product name, but keep the name easy to change.

CORE USER FLOW

1. The landing page explains the service in one short sentence: “Find your next favorite song from the songs you already love.”

2. The user searches for a song using a prominent search field. Support inputs such as:

   - Song title

   - Artist name

   - Song title + artist

3. Show autocomplete suggestions with song title, artist, and album artwork placeholder.

4. After selection, show the chosen track as the reference song.

5. Display a ranked list of similar songs, with a clear overall similarity score and a breakdown of matching qualities.

6. Let users refine the list using filters and preference controls without losing the reference song.

7. Provide helpful empty, loading, and error states. If there is no connected music data source yet, use realistic mock data and make the UI ready to connect to a music API later. Do not imply that mock results are live analysis.

SIMILARITY AND RESULTS

Each result should show:

- Rank number

- Album art or an attractive generated-color placeholder

- Song title and artist

- Album and release year, if available

- Overall similarity percentage

- Individual match percentages for:

  - Voice / vocals

  - Instrumentation

  - Genre

  - Mood

  - Tempo / rhythm

  - Production / sound

- A short explanation, such as “Similar airy vocals and sparse, late-night production.”

- A popularity indicator or score

- A clear action to save the song to a shortlist

Make the score breakdown easy to scan. Use small labeled bars, chips, or a compact expandable panel. The overall score should be visually prominent but not overwhelm the song title and artist.

Use a weighted overall similarity score based on the user’s chosen priorities. Let users adjust priorities with sliders or toggles, and update displayed scores and ordering immediately when using mock data. Explain that changing priorities changes how recommendations are ranked.

REFERENCE EXAMPLE

Include a demo using “past won’t leave my bed” by Joji as the reference song. In demo/mock mode, include other Joji tracks as examples of voice similarity, alongside tracks by other artists that can match on mood, instrumentation, genre, or production. Label all demo data as sample recommendations rather than verified audio analysis.

FILTERS AND DISCOVERY CONTROLS

Provide controls for:

- Artist:

  - Include any artist

  - Exclude the reference artist

  - Choose one or more artists

  - Search for artists

- Popularity:

  - A range slider from underground to mainstream

  - Clear labels such as “Underground,” “Emerging,” and “Mainstream”

  - A mode to prioritize lesser-known artists

- Genre:

  - Multi-select genre chips or a searchable selector

  - Example genres: Alternative R&B, Indie Pop, Bedroom Pop, Hip-Hop, Rock, Electronic, Folk, Soul

- Release period:

  - Range slider or year range fields

  - Presets such as “Any time,” “Last 5 years,” “2010s,” “2000s,” and “Before 2000”

- Similarity dimensions:

  - Toggles or adjustable weights for vocals, instrumentation, genre, mood, tempo, and production

- Optional sorting:

  - Best overall match

  - Best vocal match

  - Best instrumental match

  - Most underground

  - Most popular

  - Newest

  - Oldest

Include a “Reset filters” action and visible active-filter chips so users can tell what is affecting the list. On smaller screens, put filters in a slide-over panel or bottom sheet.

LAYOUT AND VISUAL DESIGN

Create an original dark music-discovery interface inspired by the broad visual language of streaming apps, not a copy of any specific product.

Visual direction:

- Deep charcoal or near-black background

- Bright but restrained green accent color

- White primary text and muted gray supporting text

- Soft cards with subtle borders and rounded corners

- Colorful album-art blocks or gradients to bring life to the page

- Strong typography and clear spacing

- Small animation on hover and when filters update

- Accessible contrast and visible keyboard focus states

Suggested page structure:

- Top navigation with original wordmark, “Discover,” “Saved,” and a profile/settings button

- Main heading and subtitle

- Large search field with a submit button

- Selected reference-song card

- Two-column discovery area:

  - Filters and priorities on the left

  - Ranked results on the right

- On mobile, stack the content and make filters collapsible

- Saved-songs view showing songs the user bookmarked during the session

Avoid copying Spotify’s exact navigation, icons, spacing, wording, player, or card layout. Use original component styling and a distinct product identity.

INTERACTIONS

- Search suggestions appear while typing.

- Selecting a suggestion sets the reference track.

- Submitting a title that does not match a suggestion should show a friendly “We couldn’t find that track” state and offer close matches.

- Changing a filter immediately updates the visible results.

- Changing similarity priorities reorders results and updates the weighted overall score.

- Saved songs can be added or removed and appear in the Saved view.

- Sorting and filters should work together.

- Include a “Surprise me” action that selects a sample reference track and shows recommendations.

- Provide clear reset and back-to-discovery actions.

- Keep the interface usable by keyboard and screen readers.

DATA AND IMPLEMENTATION

For the first version, build the full front-end experience with realistic mock song data. Keep data and UI logic separated so a real music catalog or audio-feature API can be connected later. Do not claim that the website can identify audio characteristics from a typed song unless a real data source provides that analysis.

Create a small mock catalog with enough variety to demonstrate:

- Same-artist recommendations

- Similar vocals across different artists

- Similar instrumentation

- Similar mood or genre

- Underground discoveries

- Different release periods

Make the experience feel complete even without an account or API key. Persist saved songs and filter preferences locally if practical. Include clear feedback when a song is saved.

QUALITY BAR

- The site should look production-ready, not like a generic dashboard template.

- Prioritize the song search and ranked recommendations as the main experience.

- Ensure every control works with the mock data.

- Make layouts responsive for desktop, tablet, and mobile.

- Use reusable components and consistent spacing, typography, colors, and interaction states.

- Add useful sample content so the page looks populated on first load.

- Keep the interface focused and easy to understand for someone discovering the product for the first time.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/7904f1d2-6179-5b63-ba0e-d369fa10e1ac).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
