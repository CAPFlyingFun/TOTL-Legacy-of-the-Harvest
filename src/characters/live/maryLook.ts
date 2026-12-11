// characters/live/maryLook.ts
// ------------------------------------------------------------
// v0.3.56 MARY'S BODY AS THE CHARACTER BUILDER SAVES IT: her look "maryResearchSuit" (the one mary.glb and
// mary-live.glb were exported from: mary.json `from.look`), taken from Galaxy Defenders: Motherlands
// (Game/src/heroine/looks, as the game's LOOKS give it, her head on) at v0.2.201. Only her BODY is used: the hidden
// live body opens bare (liveBody.ts `bareBook`), so her clothes, hair and paint are never loaded.
// ------------------------------------------------------------
/* eslint-disable */
export const MARY_LOOK_NAME = "Blaze";
export const MARY_BODY: Readonly<Record<string, unknown>> = {
  "model": "v2-body",
  "bump": 10,
  "shape": "{\"version\":1,\"shape\":{\"bellyLower\":5,\"navel\":20,\"babyFloat\":200,\"breastSize\":5,\"milk\":50,\"breastBounce\":200,\"walkBob\":200,\"walkSway\":200,\"legGap\":1.5}}",
  "refine": false,
  "random": {
    "rules": {},
    "groups": []
  },
  "pregnancy": {
    "pregnant": true,
    "week": null,
    "weekAtBump": null,
    "firstWeekBump": 10,
    "deliveryBump": 150,
    "deliveryWeek": 42,
    "afterBump": 30,
    "births": null
  },
  "head": {
    "hair": {
      "style": "wavy-ponytail",
      "length": 0.6,
      "colour": "#4e2716"
    },
    "eyes": {
      "colour": "#6c7a42",
      "inner": "#bf8f45"
    },
    "brows": {
      "colour": "#4a2b1d",
      "amount": 1,
      "arch": 0.4
    },
    "lips": {
      "colour": null,
      "amount": 0.55
    },
    "lashes": 1,
    "face": {
      "eyeSize": -0.6,
      "eyeTilt": -1,
      "browHeight": -1.6,
      "noseTip": 0.7,
      "noseBridge": 0.3,
      "noseWidth": 0.2,
      "earSize": 0.4
    },
    "marks": {
      "amount": 0.85,
      "size": 0.3,
      "colour": null,
      "nose": true,
      "cheeks": true,
      "forehead": false,
      "shoulders": true
    },
    "detail": {
      "crease": 0.6,
      "smile": 0.3,
      "philtrum": 0.5
    }
  }
};
