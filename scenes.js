// Illustrations and hit regions share the 400 × 300 drawing coordinate system.
// Only the finished illustrations are served to players.
const stories = [
  ['Waffle Weather Report','frog','waffle','cloud','studio','weatherman'],
  ['Pigeon Pizza Pilot','bird','pizza','wing','sky','aviator'],
  ['Disco at the Duck Pond','duck','record','note','stage','star'],
  ['Cat Runs the Sushi Train','cat','sushi','fish','cafe','chef'],
  ['Rabbit on the Moon','rabbit','carrot','planet','space','astronaut'],
  ['Bear Hires a Honey Detective','bear','honey','glass','office','detective'],
  ['Penguin Ice Cream Emergency','penguin','cone','snow','cafe','chef'],
  ['Fox Delivers the Stars','fox','parcel','star','sky','aviator'],
  ['The Great Pancake Opera','pig','pancake','note','stage','star'],
  ['Frog Opens a Potion Shop','frog','potion','moon','office','wizard'],
  ['Hamster in Mission Control','bear','rocket','planet','space','astronaut'],
  ['The Midnight Carrot Heist','rabbit','carrot','key','office','detective'],
  ['Octopus Spins Vinyl','octopus','record','note','stage','star'],
  ['Duck Flies a Sandwich','duck','sandwich','wing','sky','aviator'],
  ['The Cosmic Tea Break','cat','cup','planet','space','wizard'],
  ['Pig Judges the Bake-Off','pig','cake','cherry','cafe','chef'],
  ['Raccoon Files a Fish Report','raccoon','fish','glass','studio','weatherman'],
  ['The Penguin Time Machine','penguin','clock','key','space','detective'],
  ['Fox and the Haunted Radio','fox','radio','moon','stage','wizard'],
  ['Octopus Takes the Night Shift','octopus','cup','clock','office','weatherman']
];
const palettes = {
  studio:['#b2dbbf','#488f84','#ffdb83'], sky:['#a6d9ed','#537cad','#f6a16d'],
  stage:['#c5b2e4','#775595','#ffc878'], cafe:['#ffd5a3','#d58771','#82c3aa'],
  space:['#7986ab','#444e77','#e7ba7e'], office:['#cddab3','#839c80','#e0ab75']
};
const ink = '#30373c';
const circle = (x,y,r,fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const oval = (x,y,rx,ry,fill) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
const box = (x,y,w,h,r,fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const path = (d,fill='none') => `<path d="${d}" fill="${fill}"/>`;
const group = (x,y,s,body,angle=0) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})">${body}</g>`;
const gold='#ffd173', red='#ec806b', cream='#fff1cf', mint='#89c7ae';
const motifs = {
  waffle:box(-16,-16,32,32,5,gold)+path('M-8-15v30M2-15v30M11-15v30M-15-7h30M-15 4h30'),
  cloud:path('M-20 9Q-27-3-14-7Q-10-25 3-13Q15-17 17-6Q29 3 17 9Z',cream),
  pizza:path('M-20-13Q0-22 20-13L2 20Z',gold)+circle(-6,-6,3,red)+circle(5,2,3,red),
  wing:path('M-18 13Q-18-2 17-16Q20-6 8-3L16-5Q15 5 1 8L7 7Q2 17-18 13Z',cream),
  record:circle(0,0,19,ink)+circle(0,0,12,'#626270')+circle(0,0,6,red)+circle(0,0,1,cream),
  note:path('M-9 9V-10L13-16V4M-9-5l22-6')+oval(-13,10,6,4,ink)+oval(9,5,6,4,ink),
  sushi:box(-19,-6,38,20,8,cream)+box(-20,-12,40,13,6,red)+box(-4,-12,8,26,2,ink),
  fish:path('M-18 0Q-5-19 12-4L22-11V11L12 4Q-5 19-18 0Z',mint)+circle(-9,-2,2,ink),
  carrot:path('M-13-9L15-4-11 20Z',red)+path('M0-7l4-14 3 12 9-7-6 12',mint),
  planet:circle(0,0,13,gold)+oval(0,2,22,4,'none'),
  honey:box(-14,-12,28,31,7,gold)+box(-15,-16,30,7,2,cream)+oval(0,3,8,5,red),
  glass:circle(-4,-5,12,'#bee8e2')+path('M5 5l13 15 4-4L8 2Z',gold),
  cone:path('M-13 0h26L0 23Z',gold)+circle(0,-7,14,'#efa4bc'),
  snow:path('M0-17v34M-15-9l30 18M-15 9l30-18M-5-13l5 4 5-4M-5 13l5-4 5 4'),
  parcel:box(-17,-14,34,29,2,'#dea879')+box(-4,-14,8,29,0,cream),
  star:path('M0-18l5 12 13 1-10 8 3 13L0 9l-12 7 3-13-10-8 14-1Z',gold),
  pancake:oval(0,9,22,7,gold)+oval(0,3,22,7,gold)+oval(0,-4,21,7,'#d79d60')+box(-5,-10,10,7,2,cream),
  potion:path('M-6-18H6V-6Q28 17 6 19H-6Q-28 17-6-6Z',mint)+box(-7,-20,14,5,1,'#cc9167'),
  moon:path('M7-18Q-4 1 16 10Q-3 28-15 7Q-22-10 7-18Z',gold),
  rocket:path('M0-21Q18-9 10 13H-10Q-18-9 0-21Z',cream)+circle(0,-3,5,mint)+path('M-6 13l6 12 6-12Z',red),
  key:circle(-10,-4,8,gold)+path('M-3-2l22 6-2 7-5-1 1-4-17-4Z',gold),
  sandwich:path('M-22 9l42-22v25Z',gold)+path('M-22 4l42-22V6Z',cream),
  cup:path('M10-9q22-5 15 9-3 5-13 5')+path('M-17-11h32v13q-3 17-17 15-15-1-15-15Z',cream),
  cake:box(-18,-6,36,22,3,'#e9a0a2')+path('M-18-6Q-18-17 0-14T18-6v6q-4 4-8-1-5 6-10 1-5 5-9-1-6 5-9-1Z',cream),
  cherry:circle(-7,6,8,red)+circle(10,8,8,red)+path('M-7-2q6-9 8-18 9 9 9 20'),
  clock:circle(0,0,17,cream)+path('M0-11V0l8 5'),
  radio:box(-21,-12,42,28,4,mint)+circle(8,1,9,cream)+path('M-14-5h7m-7 6h7M0-12l16-12')
};

function portrait(animal,job,accent) {
  const fur = {frog:'#91bd76',bird:'#aab3c8',duck:gold,cat:'#e7a177',rabbit:cream,bear:'#b98967',
    penguin:'#525c70',fox:'#da855d',pig:'#efa4a2',octopus:'#d99aaa',raccoon:'#a4aca8'}[animal];
  let ears = '';
  for (const side of [-1,1]) {
    const x = side*30;
    if (animal === 'rabbit') ears += oval(x,-43,10,33,fur)+oval(x,-45,4,21,'#ddb2ac');
    if (['fox','cat','raccoon'].includes(animal)) ears += group(x,-29,1,path('M-12 4L0-23 13 3Z',fur));
    if (['bear','pig','frog'].includes(animal)) ears += circle(x,-26,12,fur);
    if (animal === 'octopus') ears += path(`M${x} 4q${side*16} 35 ${side*32} 12q0 38 ${-side*32} 16Z`,fur);
  }
  const bill = ['duck','bird','penguin'].includes(animal) ? oval(0,9,15,6,gold)
    : animal==='pig' ? oval(0,9,16,9,'#d98991')+circle(-6,9,2,ink)+circle(6,9,2,ink)
    : path('M-4 6q4 3 8 0M0 8q-2 9-11 6');
  const hats = {
    wizard:path('M-30-33l23-48 9 16 14 31Z','#7773ae')+oval(-2,-32,33,5,'#9991ce'),
    chef:path('M-18-34v-11q-18-8-6-21 8-6 14-1 9-18 21-4 15-7 21 7 3 10-10 15v15Z',cream),
    aviator:path('M-37-16q-1-46 37-42 34 0 37 42l-9-9q-26-22-57 0Z','#aa785e')+oval(-13,-35,11,7,mint)+oval(12,-35,11,7,mint),
    detective:path('M-31-31l10-21 23 3 11-7 14 25Z','#b49369')+oval(0,-31,38,5,'#cba678'),
    astronaut:oval(0,-4,53,49,'none')+box(-53,-9,8,24,3,cream)+box(44,-9,8,24,3,cream),
    star:path('M-17 30l17 8 17-8v19L0 41l-17 8Z',red),
    weatherman:path('M-7 29H7l-3 6 5 13-9 7-8-8 5-12Z',red)
  };
  return box(-39,21,78,59,22,accent)+ears+oval(0,-2,42,34,fur)+
    (animal==='raccoon'?oval(0,-4,31,11,'#646b70'):'')+
    circle(-16,-5,3.4,ink)+circle(16,-5,3.4,ink)+bill+hats[job];
}

function backdrop(setting,colors) {
  const [sky,wall,trim] = colors;
  let detail = '';
  if (setting==='stage') detail=path('M0 0h108q-20 80-86 94L0 207ZM400 0H292q20 80 86 94l22 113Z',wall);
  if (setting==='space'||setting==='sky') detail=group(76,57,1.8,motifs[setting==='sky'?'cloud':'planet'])+group(345,85,1.3,motifs[setting==='sky'?'cloud':'moon']);
  if (setting==='office') detail=box(24,34,116,90,3,cream)+path('M82 34v90M24 80h116')+box(275,56,101,66,2,trim);
  if (setting==='cafe') for(let i=0;i<10;i++) detail+=box(i*40,-18,40,57,9,i%2?cream:trim);
  if (setting==='studio') detail=box(29,38,111,77,5,cream)+group(83,75,1.5,motifs.cloud)+box(292,52,79,53,4,trim);
  return box(0,0,400,300,0,sky)+detail+path('M0 170Q100 147 200 173T400 169V300H0Z',wall)+
    box(0,212,400,88,0,trim)+path('M0 222h400');
}

const levels = stories.map(([title,animal,prop,detail,setting,job],i) => {
  const flip = i%2 === 1;
  const mirror = x => flip ? 400-x : x;
  const colors = palettes[setting];
  const size = 17 - i*0.49;
  const sites = [[51,155],[131,76],[272,65],[346,144],[92,250],[207,250],[314,252],[260,167]];
  const targets = Array.from({length:5}, (_,j) => (i*3+j*3)%sites.length);
  function render(changed) {
    let art = backdrop(setting,colors);
    // Set dressing grows denser as the differences shrink.
    for(let j=0;j<4+i;j++) {
      const x=15+((j*79+i*19)%369), y=20+((j*47+i*11)%179);
      art += group(x,y,0.20+(j%3)*0.06,motifs[detail],j%2?18:-16);
    }
    art += group(mirror(187),146,1.06,portrait(animal,job,colors[2]),(i%3-1)*5);
    const furniture = {
      studio:box(-80,15,160,22,5,'#657f88')+group(52,-1,0.7,path('M0 20V0')+box(-6,-16,12,22,6,ink)),
      sky:path('M-80 3q84 33 160-10-27 46-120 42Z',red)+path('M-18 18l-43 26 73-18Z',gold)+circle(55,24,9,cream),
      stage:box(-78,12,156,23,5,ink)+oval(-41,14,23,7,'#878190')+oval(41,14,23,7,'#878190')+circle(0,20,3,gold),
      cafe:oval(0,23,81,11,cream)+group(0,10,1.2,motifs[prop]),
      space:path('M-84 8q82 28 168 0-17 44-83 41-65 0-85-41Z',mint)+[-42,0,42].map(x=>circle(x,28,6,gold)).join(''),
      office:box(-60,6,68,29,3,'#9ba9b4')+path('M-64 36h82l-8 4h-76Z',cream)+group(54,19,0.8,motifs.cup)
    };
    art += group(mirror(187),198,1,furniture[setting]);
    art += group(mirror(84),205,1.45,motifs[prop],-9)+group(mirror(314),211,1.04,motifs[prop],13);
    sites.forEach(([x,y],slot) => {
      const type=(slot+i)%4;
      const altered=changed && targets.includes(slot);
      let piece=motifs[slot%2?detail:prop];
      if(altered) {
        if(type===0) piece='';
        if(type===1) piece=motifs[slot%2?prop:detail];
        if(type===2) piece+=circle(0,0,8,red);
        if(type===3) piece+=path('M-10 5l8-14 11 14Z',cream);
      }
      art+=group(mirror(x),y,size/21,piece,(slot%3-1)*13);
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><g stroke="${ink}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${art}</g></svg>`;
  }
  return {id:'story-'+(i+1),title,spots:targets.map(slot=>[mirror(sites[slot][0])/4,sites[slot][1]/3,(size+5)/3]),
    original:render(false), alternate:render(true)};
});
module.exports = levels;
