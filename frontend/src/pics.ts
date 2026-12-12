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
export const thumbs:Record<string,string>={window,door,vanity:thumbsvanity,tub:thumbstub,counter:thumbscounter,sofa:thumbssofa,chair:thumbschair,table:thumbstable,plant:thumbsplant,seat:thumbsseat,bed:thumbsbed,tv:thumbstv,lamp:thumbslamp,ac:thumbsac,curtain:thumbscurtain,sensor:thumbssensor}
export const top:Record<string,string>={window,door,vanity:topvanity,tub:toptub,counter:topcounter,sofa:topsofa,chair:topchair,table:toptable,plant:topplant,seat:topseat,bed:topbed,tv:toptv,lamp:toplamp,ac:topac,curtain:topcurtain,sensor:topsensor}
export const sizes:Record<string,[number,number]>={
 sofa:[2.68,1.04],chair:[.9,.94],seat:[.54,.54],bed:[1.8,2],tv:[.5,2],plant:[.65,.65],table:[1.42,.76],
 lamp:[.4,.4],ac:[1.34,.35],curtain:[1.8,.16],sensor:[.36,.36],counter:[2.4,.63],tub:[1.7,.8],vanity:[.98,.54],
 door:[.9,.14],window:[1.4,.14]
}
