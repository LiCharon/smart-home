import window from './window.svg'
import door from './door.svg'
import thumbssofa from './thumbs/sofa.png'
import thumbschair from './thumbs/chair.png'
import thumbstable from './thumbs/table.png'
import thumbsplant from './thumbs/plant.png'
import thumbsseat from './thumbs/seat.png'
import thumbsbed from './thumbs/bed.png'
import thumbstv from './thumbs/tv.png'
import thumbslamp from './thumbs/lamp.png'
import thumbsac from './thumbs/ac.png'
import thumbscurtain from './thumbs/curtain.png'
import thumbssensor from './thumbs/sensor.png'
import topsofa from './top/sofa.png'
import topchair from './top/chair.png'
import toptable from './top/table.png'
import topplant from './top/plant.png'
import topseat from './top/seat.png'
import topbed from './top/bed.png'
import toptv from './top/tv.png'
import toplamp from './top/lamp.png'
import topac from './top/ac.png'
import topcurtain from './top/curtain.png'
import topsensor from './top/sensor.png'
import thumbscounter from './thumbs/counter.png'
import topcounter from './top/counter.png'
import thumbstub from './thumbs/tub.png'
import toptub from './top/tub.png'
import thumbsvanity from './thumbs/vanity.png'
import topvanity from './top/vanity.png'
import thumbsToilet from './thumbs/toilet.png'
import topToilet from './top/toilet.png'
import thumbsFridge from './thumbs/fridge.png'
import topFridge from './top/fridge.png'
import thumbsDiningTable from './thumbs/dining-table.png'
import topDiningTable from './top/dining-table.png'
import thumbsWardrobe from './thumbs/wardrobe.png'
import topWardrobe from './top/wardrobe.png'
import thumbsDesk from './thumbs/desk.png'
import topDesk from './top/desk.png'
import thumbsShoeCabinet from './thumbs/shoe-cabinet.png'
import topShoeCabinet from './top/shoe-cabinet.png'
import thumbshumidifier from './thumbs/humidifier.png'
import thumbsdehumidifier from './thumbs/dehumidifier.png'
import tophumidifier from './top/humidifier.png'
import topdehumidifier from './top/dehumidifier.png'
export const thumbs:Record<string,string>={humidifier:thumbshumidifier,dehumidifier:thumbsdehumidifier,toilet:thumbsToilet, fridge:thumbsFridge, 'dining-table':thumbsDiningTable, wardrobe:thumbsWardrobe, desk:thumbsDesk, 'shoe-cabinet':thumbsShoeCabinet,
 window,door,vanity:thumbsvanity,tub:thumbstub,counter:thumbscounter,sofa:thumbssofa,chair:thumbschair,table:thumbstable,plant:thumbsplant,seat:thumbsseat,bed:thumbsbed,tv:thumbstv,lamp:thumbslamp,ac:thumbsac,curtain:thumbscurtain,sensor:thumbssensor}
export const top:Record<string,string>={humidifier:tophumidifier,dehumidifier:topdehumidifier,toilet:topToilet, fridge:topFridge, 'dining-table':topDiningTable, wardrobe:topWardrobe, desk:topDesk, 'shoe-cabinet':topShoeCabinet,
 window,door,vanity:topvanity,tub:toptub,counter:topcounter,sofa:topsofa,chair:topchair,table:toptable,plant:topplant,seat:topseat,bed:topbed,tv:toptv,lamp:toplamp,ac:topac,curtain:topcurtain,sensor:topsensor}
export const sizes:Record<string,[number,number]>={
 humidifier:[.28,.28],dehumidifier:[.40,.30],
 toilet:[.72,1.10],fridge:[.70,.72],'dining-table':[1.15,.72],wardrobe:[1.60,.60],desk:[1.10,.52],'shoe-cabinet':[.90,.32],
 sofa:[2.68,1.04],chair:[.9,.94],seat:[.54,.54],bed:[1.8,2],tv:[.5,2],plant:[.65,.65],table:[1.42,.76],
 lamp:[.4,.4],ac:[1.34,.35],curtain:[1.8,.16],sensor:[.36,.36],counter:[2.4,.63],tub:[1.7,.8],vanity:[.98,.54],
 door:[.9,.14],window:[1.4,.14]
}
