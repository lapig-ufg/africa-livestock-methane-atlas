# Africa Livestock Methane Atlas

Static preview of the **Africa Livestock Methane Atlas**, developed at [LAPIG](https://lapig.iesa.ufg.br/) — Federal University of Goiás (UFG).

**Live site:** https://lapig-ufg.github.io/africa-livestock-methane-atlas/

## What is in this repository

- `index.html`, `style.css`, `app.js` — map interface, country/province selection, charts and pixel inspection.
- `mitigation.js`, `mitigation-data.json` — methane mitigation dashboard based on the IIASA–GAINS MTFR 2030 estimates.
- `atlas.json` — country boundaries, atlas metadata and the data index used by the map.
- `africa-rgb.webp` — NASA Blue Marble basemap.
- `vendor/geotiff.js` — GeoTIFF reader used by the optional native-raster mode.

## Data note

This repository contains the **preview export**. The emissions raster pack (`maps/`, `samples/`, `detail/`, `cost-zones/`) and the populated `summary` / `headcountSummary` fields in `atlas.json` are not included in this export. As a result, the **Emissions** tab runs in preview mode and shows no values. The **Methane mitigation** tab works with the included GAINS table.

To enable the emissions view, add the raster pack and replace `atlas.json` with the populated export, keeping the same file layout.

## Run locally

```sh
python -m http.server 8000
```

Then open <http://localhost:8000/>.

## Deployment

The site is published with GitHub Pages from the `main` branch, repository root. The `.nojekyll` file disables Jekyll processing so the static files are served as-is.

## Sources and credits

- Livestock headcounts: Global Pasture Watch (Parente et al., 2026), adjusted to FAOSTAT national totals. [doi:10.7717/peerj.21494](https://doi.org/10.7717/peerj.21494)
- Mitigation estimates: Höglund-Isaksson et al. (2026), IIASA–GAINS methane emissions, mitigation potential and costs, v4.1c. [doi:10.5281/zenodo.21372813](https://doi.org/10.5281/zenodo.21372813) — CC BY-NC-SA.
- Boundaries: Natural Earth.
- Imagery: NASA Blue Marble / GIBS.
