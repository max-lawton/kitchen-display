# Kitchen Display

A Raspberry Pi kiosk for the kitchen that shows a calendar, news, weather, photos and a clock. You control it from your phone by scanning a QR code on the screen.

The calendar and photos show sample data until you add your Google links. The Pi install script has been rehearsed on a Mac, but not yet run on a real Raspberry Pi.

## Run it on your computer

Needs [Node](https://nodejs.org) 22 or newer.

```
./run.sh
```

This starts the server and opens <http://localhost:3000/display>. Press Control-C to stop. The display only opens on the computer running it, because it shows your calendar and photos.

## Install it on the Raspberry Pi

You need a Pi running an up-to-date **Raspberry Pi OS with desktop** (not Lite). When you set up its card in Raspberry Pi Imager, set your Wi-Fi and time zone, choose a name such as `kitchen`, and turn on SSH. SSH lets you do the rest from your computer, without a keyboard on the Pi.

1. Copy this folder to the Pi. Run this from the folder on your computer, with your Pi's user name and name:

   ```
   rsync -av --exclude node_modules --exclude cache --exclude .remote-code ./ your-name@kitchen.local:kitchen-display/
   ```

2. Install it on the Pi:

   ```
   ssh your-name@kitchen.local
   cd kitchen-display
   ./install.sh
   ```

3. Say yes to the restart at the end. The Pi then opens the display by itself.

From then on, the Pi opens the display at every boot, reopens it if it crashes, and turns the screen off overnight.

- **After changing `.env` on the Pi:** run `./run.sh` there.
- **To get the latest version from GitHub:** run `./update.sh` on the Pi (see below).
- **If the display doesn't open:** run `journalctl -u kitchen-display -n 30` on the Pi to see the server's messages.
- **To stop it starting by itself:** run `./install.sh --remove`.

## Update from GitHub

```
./update.sh
```

This downloads the latest version. On the Pi it also restarts the display. Settings you changed on that computer or from the phone are kept, and so are your links in `.env`. To use the settings from GitHub instead, run `./update.sh --settings`.

If the repository is private, the Pi needs permission the first time. `./update.sh` shows you how: you make a key on the Pi and add it to the repository on GitHub as a read-only deploy key.

## Use the phone remote

1. Put your phone on the same Wi-Fi as the display.
2. Scan the QR code on the display with the iPhone's Camera app.
3. To keep it like an app, tap Share in Safari, then **Add to Home Screen**.

Anyone on your Wi-Fi who scans it can use the remote. If scanning doesn't work, open the address next to the QR code and type in the access code, which is in the `.remote-code` file.

- **Adding another phone:** tap "Add a phone" on the remote. The QR code shows on the display for a minute.
- **No phone can connect:** restart the display. If the QR code isn't part of the current view, it shows for a minute at startup, even at night.
- **Locking out old phones:** delete `.remote-code` and restart the server. Every phone then needs to scan the new code.

## Connect Google Calendar and Google Photos

Both links go in `.env`. Restart the server after changing it (`./run.sh`).

**Calendar**

1. On a computer, open Google Calendar's settings and pick your calendar in the left sidebar.
2. Under "Integrate calendar", copy the **Secret address in iCal format**. It ends in `.ics`.
3. Paste it after `GOOGLE_CALENDAR_1=` in `.env`.

You can also put a downloaded `.ics` file in this folder and write its name after `GOOGLE_CALENDAR_1=`. A file doesn't update by itself, though: new events only show after you replace it. If you can't find the secret address on a work or school account, the administrator may have turned it off.

To show more calendars, add `GOOGLE_CALENDAR_2=` and so on to `.env`, then list each one in `config.json`:

```json
"calendars": [
  { "link": "GOOGLE_CALENDAR_1", "name": "Alex", "color": "blue" },
  { "link": "GOOGLE_CALENDAR_2", "name": "Sam", "color": "tomato" }
]
```

The colors are `tomato`, `mustard`, `leaf` and `blue`.

**Photos**

1. In Google Photos, make an album for the kitchen.
2. Open it, choose Share, then create a link. It starts with `https://photos.app.goo.gl/`.
3. Paste it after `GOOGLE_PHOTOS_ALBUM=` in `.env`.

To show more albums, add a line for each: `GOOGLE_PHOTOS_ALBUM_2=`, `GOOGLE_PHOTOS_ALBUM_3=` and so on. Their photos play as one slideshow. If one link stops working, the other albums keep updating and the phone remote says which link it is.

Photos you add to an album appear within 30 minutes. `maxPhotos` in `config.json` is how many photos the display keeps from each album. If an album has more than that:

- With `shuffle` on, a fifth of them are the photos added most recently. The rest are picked from the whole album, and some are swapped every day until every photo has had a turn.
- With `shuffle` off, you get the photos added most recently.

## Set your city, news and photos

The easiest way is the **Settings** section of the phone remote, where you can also add a news site by typing its address. The same settings are under `widgets` in `config.json`, and changes show up as soon as you save.

- **Weather:** set `location` to your city and its full state or country name, such as `"Boston, Massachusetts"`. `units` is `fahrenheit` or `celsius`, and `days` is the length of the forecast.
- **News:** each entry in `feeds` has a `name` to show and the `url` of an RSS feed. Many news sites have one. The feeds take turns, starting with the top story from the first. The panel moves on to the next headlines every `secondsPerPage` seconds.
- **Photos:** `shuffle` is `true` for a random order, where every photo shows once before any repeats, or `false` to go through the albums in order.

If something here is wrong, the phone remote says what.

## Hardware

- Raspberry Pi 4 or 5
- Landscape screen, no touch
- No keyboard or mouse; the phone remote is the only control

## How it works

One small Node server on the Pi does everything:

- **`/display`**: the full-screen kiosk page, opened by Chromium at boot.
- **`/remote`**: the phone page with big buttons. Changes show on the display instantly.
- **Data fetching**: the server gets the calendar, news and weather, so keys never reach the browser. It also caches the results, so a Wi-Fi drop doesn't blank the screen.

The pages are plain HTML, CSS and JavaScript with no build step: edit a file and refresh.

## Project layout

```
config.json      layout, theme, city, news feeds and all other settings
.env             private links and API keys (never committed to git; copy .env.example to start)
.remote-code     the phone remote's access code, made by the server
cache/           saved copies of calendar data and photos, made by the server
server/          server, data fetching and the remote's buttons
widgets/         one folder per widget: calendar, news, weather, clock, photos, remote (the QR code)
public/          display and remote pages
install.sh       sets up the Raspberry Pi
run.sh           runs it on your computer, or restarts it on the Pi
update.sh        gets the latest version from GitHub
photos/          slideshow images, used when there are no Google Photos albums
scripts/         keeps the display open on the Pi
```

## Configuration

- **Settings** go in `config.json`. Save the file and the display updates by itself. The phone remote saves its changes there too.
- **Secrets** go in `.env`, including the Google links, because anyone who has them can see your calendar or album.

If an edit breaks `config.json`, the display keeps the last working settings and shows what's wrong.

| Setting | What it does |
|---|---|
| `activeView` | Which view is on screen: `dashboard`, `calendar` or `photos` |
| `theme` | `day` or `night`; the colors are in `public/themes.css` |
| `brightness` | From 20 to 100. This darkens the picture; it doesn't change the screen's backlight |
| `textSize` | `1` is normal, `1.2` is 20% bigger |
| `screenOff` | When the Pi's screen turns off and on, in 24-hour time. Remove the line to leave it on. Waking it from your phone at night keeps it on until you sleep it or the next night |
| `views` | The columns in each view, and the widgets in each column from top to bottom |
| `width`, `size` | How much room a column or widget gets compared with the ones next to it |
| `hidden` | Add `"hidden": true` to a widget in a view to hide it |
| `widgets` | Settings for each widget, such as `location`, `feeds` or `secondsPerPhoto` |
| `port` | The server's port; restart the server after changing it |

To use pictures without Google Photos, leave the `GOOGLE_PHOTOS_ALBUM` lines empty, put JPG, PNG or WebP files in `photos/`, and restart the server.

## Adding a widget

1. Make a folder in `widgets/`, for example `widgets/notes/`.
2. Add `widget.js`, which draws the widget, and `widget.css` for its styles. `widgets/news/` is a short example to copy.
3. If it needs data, add `server.js` with a `load()` function. It runs on the server, so it can use keys from `.env`.
4. To make its settings changeable from the phone, add `settings.js`. `widgets/photos/settings.js` is a short example, and `server/settings.js` lists the kinds of fields.
5. Restart the server, then add `{ "widget": "notes", "size": 1 }` to a column in `config.json`.

## Widgets

| Widget | Source | Key needed |
|---|---|---|
| Calendar | Google Calendar's private iCal link | The link goes in `.env` |
| News | RSS feeds you choose | No |
| Weather | Open-Meteo | No |
| Photos | Google Photos shared albums | The links go in `.env` |
| Clock + QR code | Built in | No |

## Phone remote

- Show, hide, resize and reorder widgets
- Switch between dashboard, calendar and photo views
- Skip or pause photos
- Change the theme and brightness
- Change the text size
- Change settings: city, news sites, photo timing and shuffle, calendar names and colors, and when the screen turns off at night
- Sleep the screen (on the Pi it turns off; on other computers the page goes black)
- Refresh the display

## Design choices

- **The calendar is read-only.** The iCal link is much simpler than a Google login, but you can't add events from the remote, and changes may take a while to appear.
- **Google Photos uses shared album links.** Google's official Photos API can't read your existing albums, so the server reads the album's public web page. Google could change that page at any time. If that happens, the photos already saved keep showing, and the code to fix is in `widgets/photos/google.js`.
- **Private links stay off the phone.** The remote can't show or change what is in `.env`, because anyone who scans the QR code can open it.
- **The QR code is the key.** It contains an access code, so other devices on the Wi-Fi can't control the display without it. Anyone who can see the screen can scan it.
- **Home network only.** The remote doesn't work away from home.
