---
"@profplum700/etsy-v3-api-client": minor
---

GPSR support ahead of Etsy's enforcement on 1 February 2027 (etsy/open-api discussion #1845). From that date Etsy rejects activating or saving an affected physical listing that has no manufacturer and no EU responsible person.

- New `getShopEconomicOperators`, `getShopEconomicOperator`, `createShopEconomicOperator` and `updateShopEconomicOperator` for the Shop Economic Operators endpoints, with the `EtsyShopEconomicOperator` type.
- `createDraftListing` and `updateListing` accept `gpsr_manufacturer_type`, `gpsr_manufacturer_id`, `gpsr_responsible_person_type`, `gpsr_responsible_person_id`, `gpsr_safety_warnings` and `gpsr_serial_number`, and `EtsyListing` returns them.
- `EtsyShop` has the read-only `is_eea_trader_for_physical_listings` and `is_eea_trader_for_digital_listings` flags, which tell you whether the shop meets the seller-side criteria.
- Send `null` in `updateListing` (`gpsr_*` fields) or `updateShopEconomicOperator` (optional fields) to clear a value. Etsy only reads `null` from a JSON body, so the client sends JSON for those calls.
