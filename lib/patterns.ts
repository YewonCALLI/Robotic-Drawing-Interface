export type Point = [number, number];
export type Lines = Point[][];
export type Preset = { id: string; name: string; kind: string; code: string; lines?: Lines; color: string };
const body: Record<string,string> = {
 Lines: `    for y in range(-size, size * 2, spacing):\n        lines.append([[0, y], [size, y + size]])`,
 Waves: `    for y in range(0, size + spacing, spacing):\n        lines.append([[x, y + spacing * 0.35 * math.sin(x / 9)]\n                      for x in range(size + 1)])`,
 Grid: `    for p in range(0, size + 1, spacing):\n        lines.append([[p, 0], [p, size]])\n        lines.append([[0, p], [size, p]])`,
 Weave: `    for y in range(0, size, spacing):\n        for x in range(0, size, spacing):\n            if (x//spacing + y//spacing) % 2 == 0:\n                lines.append([[x,y], [x+spacing,y+spacing]])\n            else:\n                lines.append([[x,y+spacing], [x+spacing,y]])`,
};
export const presets: Preset[] = Object.entries(body).map(([name, code], i) => ({id:name.toLowerCase(),name,kind:'BUILT-IN', color:'#ffffff',code:`import math\nimport random\n\n# Return a list of polylines in a 100 x 100 tile.\n# Each point is [x, y]. No Rhino imports needed.\ndef generate(size=100, spacing=10, seed=1):\n    random.seed(seed)\n    lines = []\n${code}\n    return lines\n`}));
export function builtin(kind: string, spacing = 10): Lines {
 const lines: Lines=[]; const s=100;
 if(kind==='lines') for(let y=-s;y<2*s;y+=spacing) lines.push([[0,y],[s,y+s]]);
 if(kind==='waves') for(let y=0;y<=s+spacing;y+=spacing) lines.push(Array.from({length:101},(_,x)=>[x,y+spacing*.35*Math.sin(x/9)]));
 if(kind==='grid')for(let p=0;p<=s;p+=spacing)lines.push([[p,0],[p,s]],[[0,p],[s,p]]);
 if(kind==='weave')for(let y=0;y<s;y+=spacing)for(let x=0;x<s;x+=spacing)lines.push((Math.round(x/spacing+y/spacing)%2===0)?[[x,y],[x+spacing,y+spacing]]:[[x,y+spacing],[x+spacing,y]]);
 return lines;
}
