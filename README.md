# SEEsv

Tools for cleaning up address CSVs.

## ZIP Code Filler

A static web page that fills in US ZIP codes. On the GitHub Pages site, either type (or paste from a spreadsheet) street, city and state and click **Get ZIP codes**, or upload a CSV and pick which columns hold the city, state, ZIP and street. Then download the result as a CSV.

- **Runs in the browser.** The file is never uploaded anywhere. ZIPs come from a bundled nationwide list (`data/zips.json`).
- **Single-ZIP towns** (Wakefield, MA → 01880) are filled exactly from city + state.
- **Multi-ZIP cities** (Boston) are looked up street-by-street with the free [US Census Geocoder](https://geocoding.geo.census.gov/) when a Street column is chosen and the browser is online. Rows it can't match get a dropdown of the city's ZIPs.
- **Leading zeros:** ZIPs that lost a leading zero (`1880`) are repaired to `01880`. The download keeps them; the optional "Excel-safe ZIPs" setting writes them so Excel keeps them on a double-click open too.
- Optional "ZIP status" column in the download says what happened to each row.

### Publishing with GitHub Pages

Settings → Pages → Build and deployment → Source: *Deploy from a branch*, Branch: `main`, folder `/ (root)`. The tool is then at `https://<owner>.github.io/<repo>/`.

### Running locally

The page loads `data/zips.json` with `fetch`, so serve the folder rather than double-clicking the file:

```
python3 -m http.server 8000
# then open http://localhost:8000
```

### Refreshing the ZIP list

```
pip install zipcodes
python3 scripts/build_zip_data.py data/zips.json
```
