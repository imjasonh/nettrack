# NetTrack

Chrome extension that tracks page load times and shows how much time you spend waiting for pages to load.

<img src="./bar.png" width=400px />
<img src="./pie.png" width=400px />

## What It Tracks

- **Page Load Times**: Measures actual navigation time using the Performance API
- **Active Tab Time**: Records time spent on each site (only while tab is focused)
- **Focus-Only**: Only tracks when tabs are focused—background activity is ignored

## How It Works

When you visit a page in a focused tab:
1. Records the page load duration (from navigation start to load complete)
2. Tracks total time spent on that page while focused
3. Calculates what percentage of your time was spent waiting vs. browsing

## Charts

- **Load Time as % of Active Time**: Shows which sites make you wait the most, as a percentage of total usage
- **Total Load Time per Site**: Overall time spent waiting for each domain
- **Load Time per Day**: Historical trends over the last 14 days

## Privacy

- Stores only: timestamp, hostname (not full URL), duration, and request type
- Data stored locally in IndexedDB
- No external servers or tracking
- Automatically deletes data older than 30 days

## Installation

1. Clone this repo
2. Open `chrome://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked"
5. Select the cloned repo directory
