# Carbon estimates

Roamora shows an indicative per-traveler flight estimate when Duffel provides
valid origin and destination airport coordinates and a supported route category.
The app sums great-circle segment distances (Haversine) and multiplies them by
the relevant 2026 UK Government passenger-flight greenhouse-gas factor for the
selected cabin. The factor table includes direct CO₂, CH₄, and N₂O emissions.

The estimate is rounded to 0.1 kg CO₂e and is not an airline-specific measurement.
It does not include aviation's non-CO₂ radiative-forcing effects, ground travel,
or accommodation. Estimates are omitted when airport coordinates or a supported
route factor are unavailable. Non-UK domestic flights currently have no estimate.

The factors follow the 2026 Government greenhouse gas conversion factor
methodology, including its non-UK international factors and UK domestic,
short-haul, and long-haul categories. The government paper notes uncertainty in
aviation non-CO₂ effects and defines UK short-haul routes by destination region,
not only by distance. Factors should be reviewed when the annual government set
is updated.

Source: [2026 Government greenhouse gas conversion factors for company reporting: methodology paper](https://assets.publishing.service.gov.uk/media/6a2940543b15d05a7ce3202e/2026-GHG-conversion-factors-methodology-report.pdf)
