// Stone faces per set, index = face as in Deal.faces. Riichi: FluffyStuff/riichi-mahjong-tiles (CC0).
// Traditional: lietxia/mahjong_graphic (see public/licences.txt). Its white dragon is blank, as Haku is.
import type { StoneSet } from '../game/types';
import man1 from './faces/Man1.svg?url&no-inline';
import man2 from './faces/Man2.svg?url&no-inline';
import man3 from './faces/Man3.svg?url&no-inline';
import man4 from './faces/Man4.svg?url&no-inline';
import man5 from './faces/Man5.svg?url&no-inline';
import man6 from './faces/Man6.svg?url&no-inline';
import man7 from './faces/Man7.svg?url&no-inline';
import man8 from './faces/Man8.svg?url&no-inline';
import man9 from './faces/Man9.svg?url&no-inline';
import pin1 from './faces/Pin1.svg?url&no-inline';
import pin2 from './faces/Pin2.svg?url&no-inline';
import pin3 from './faces/Pin3.svg?url&no-inline';
import pin4 from './faces/Pin4.svg?url&no-inline';
import pin5 from './faces/Pin5.svg?url&no-inline';
import pin6 from './faces/Pin6.svg?url&no-inline';
import pin7 from './faces/Pin7.svg?url&no-inline';
import pin8 from './faces/Pin8.svg?url&no-inline';
import pin9 from './faces/Pin9.svg?url&no-inline';
import sou1 from './faces/Sou1.svg?url&no-inline';
import sou2 from './faces/Sou2.svg?url&no-inline';
import sou3 from './faces/Sou3.svg?url&no-inline';
import sou4 from './faces/Sou4.svg?url&no-inline';
import sou5 from './faces/Sou5.svg?url&no-inline';
import sou6 from './faces/Sou6.svg?url&no-inline';
import sou7 from './faces/Sou7.svg?url&no-inline';
import sou8 from './faces/Sou8.svg?url&no-inline';
import sou9 from './faces/Sou9.svg?url&no-inline';
import ton from './faces/Ton.svg?url&no-inline';
import nan from './faces/Nan.svg?url&no-inline';
import shaa from './faces/Shaa.svg?url&no-inline';
import pei from './faces/Pei.svg?url&no-inline';
import haku from './faces/Haku.svg?url&no-inline';
import hatsu from './faces/Hatsu.svg?url&no-inline';
import chun from './faces/Chun.svg?url&no-inline';

// Traditional: lietxia/mahjong_graphic, index as in Deal.faces (31 is blank: no white-dragon file exists).
import tMan1 from './faces-traditional/man1.svg?url&no-inline';
import tMan2 from './faces-traditional/man2.svg?url&no-inline';
import tMan3 from './faces-traditional/man3.svg?url&no-inline';
import tMan4 from './faces-traditional/man4.svg?url&no-inline';
import tMan5 from './faces-traditional/man5.svg?url&no-inline';
import tMan6 from './faces-traditional/man6.svg?url&no-inline';
import tMan7 from './faces-traditional/man7.svg?url&no-inline';
import tMan8 from './faces-traditional/man8.svg?url&no-inline';
import tMan9 from './faces-traditional/man9.svg?url&no-inline';
import tPin1 from './faces-traditional/pin1.svg?url&no-inline';
import tPin2 from './faces-traditional/pin2.svg?url&no-inline';
import tPin3 from './faces-traditional/pin3.svg?url&no-inline';
import tPin4 from './faces-traditional/pin4.svg?url&no-inline';
import tPin5 from './faces-traditional/pin5.svg?url&no-inline';
import tPin6 from './faces-traditional/pin6.svg?url&no-inline';
import tPin7 from './faces-traditional/pin7.svg?url&no-inline';
import tPin8 from './faces-traditional/pin8.svg?url&no-inline';
import tPin9 from './faces-traditional/pin9.svg?url&no-inline';
import tSou1 from './faces-traditional/sou1.svg?url&no-inline';
import tSou2 from './faces-traditional/sou2.svg?url&no-inline';
import tSou3 from './faces-traditional/sou3.svg?url&no-inline';
import tSou4 from './faces-traditional/sou4.svg?url&no-inline';
import tSou5 from './faces-traditional/sou5.svg?url&no-inline';
import tSou6 from './faces-traditional/sou6.svg?url&no-inline';
import tSou7 from './faces-traditional/sou7.svg?url&no-inline';
import tSou8 from './faces-traditional/sou8.svg?url&no-inline';
import tSou9 from './faces-traditional/sou9.svg?url&no-inline';
import tEast from './faces-traditional/east.svg?url&no-inline';
import tSouth from './faces-traditional/south.svg?url&no-inline';
import tWest from './faces-traditional/west.svg?url&no-inline';
import tNorth from './faces-traditional/north.svg?url&no-inline';
import tHaku from './faces-traditional/haku.svg?url&no-inline';
import tHatsu from './faces-traditional/hatsu.svg?url&no-inline';
import tChun from './faces-traditional/chun.svg?url&no-inline';
import tPlum from './faces-traditional/plum.svg?url&no-inline';
import tOrchid from './faces-traditional/orchid.svg?url&no-inline';
import tChrysanthemum from './faces-traditional/chrysanthemum.svg?url&no-inline';
import tBamboo from './faces-traditional/bamboo.svg?url&no-inline';
import tSpring from './faces-traditional/spring.svg?url&no-inline';
import tSummer from './faces-traditional/summer.svg?url&no-inline';
import tAutumn from './faces-traditional/autumn.svg?url&no-inline';
import tWinter from './faces-traditional/winter.svg?url&no-inline';

const riichi: readonly string[] = [
  man1, man2, man3, man4, man5, man6, man7, man8, man9,
  pin1, pin2, pin3, pin4, pin5, pin6, pin7, pin8, pin9,
  sou1, sou2, sou3, sou4, sou5, sou6, sou7, sou8, sou9,
  ton, nan, shaa, pei, haku, hatsu, chun,
];

const traditional: readonly string[] = [
  tMan1, tMan2, tMan3, tMan4, tMan5, tMan6, tMan7, tMan8, tMan9,
  tPin1, tPin2, tPin3, tPin4, tPin5, tPin6, tPin7, tPin8, tPin9,
  tSou1, tSou2, tSou3, tSou4, tSou5, tSou6, tSou7, tSou8, tSou9,
  tEast, tSouth, tWest, tNorth, tHaku, tHatsu, tChun,
  tPlum, tOrchid, tChrysanthemum, tBamboo, tSpring, tSummer, tAutumn, tWinter,
];

export const faceUrls: Readonly<Record<StoneSet, readonly string[]>> = { riichi, traditional };
