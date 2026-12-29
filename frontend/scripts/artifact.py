# Packs a build into the one page that the copy on claude.ai is: styles, fonts, code and the 3D models inside index.html,
# the photographs and the songs beside it in assets/. Run from frontend/:
#   bunx tsc -b && bunx vite build --outDir /tmp/cruising-artifact --emptyOutDir
#   python3 scripts/artifact.py /tmp/cruising-artifact
# and publish /tmp/cruising-artifact/packed/index.html with whichever .webp and .mp3 files of assets/ the copy does not have yet.
# The copy declares the capabilities motion (tilt steering) and downloads (the photo mode's Save picture).
import re,sys,base64,pathlib
root=pathlib.Path(sys.argv[1]); A=root/'assets'
# Asks phone visitors for the motion sensor as the page opens; the game's own source has no need of it.
MOTION="<script>\n// Inside claude.ai the sensor is closed until the visitor lets this page have it. Saying yes reloads the page, so ask before a drive, not during one.\nif (matchMedia('(pointer: coarse)').matches) (async () => {\n  try { if (localStorage.getItem('cruising.tilt') === 'off') return } catch {}\n  const may = await window.claude?.use('permissions')\n  if (may && (await may.state('motion')) === 'prompt') await may.request(['motion'])\n})().catch(() => {}) // the buttons steer\n</script>"
# The models are fetched by name: answer those from what is inlined here.
GLUE='B=new Map,f=fetch,c=URL.createObjectURL;URL.createObjectURL=b=>{const u=c.call(URL,b);B.set(u,b);return u};window.fetch=(q,o)=>{const u=q.url??String(q),k=Object.keys(G).find(k=>u.endsWith(k));return k?Promise.resolve(new Response(Uint8Array.from(atob(G[k]),c=>c.charCodeAt(0)))):B.has(u)?Promise.resolve(new Response(B.get(u))):f(q,o)}}'
b64=lambda n: base64.b64encode((A/n).read_bytes()).decode()
page=(root/'index.html').read_text(); js=next(A.glob('index-*.js')).read_text(); css=next(A.glob('index-*.css')).read_text()
css=re.sub(r'url\(\./([^)]+\.woff2)\)',lambda m:f'url(data:font/woff2;base64,{b64(m[1])})',css)
css=re.sub(r',\s*url\(\./[^)]+\.woff\)\s*format\([^)]*\)','',css)
assert 'url(./' not in css
js,n=re.subn(r'new URL\(`([^`]+)`,import\.meta\.url\)',r'new URL("assets/\1",document.baseURI)',js)
assert n and 'import.meta' not in js and '</script' not in js
names=[p.name for p in sorted(A.glob('*.glb')) if p.name in js]
models=','.join(f'"{n}":"{b64(n)}"' for n in names)
page,k=re.subn(r'\s*<script type="module"[^>]*></script>','',page); assert k==1
page,k=re.subn(r'\s*<link rel="preload" as="font"[^>]*>','',page); assert k==1 # the fonts are inside the page here
page,k=re.subn(r'\s*<link rel="stylesheet"[^>]*>',lambda m:'\n<style>'+css+'</style>',page); assert k==1
assert page.count('</body>')==1
page=page.replace('</body>',MOTION+'\n<script type="module">{const G={'+models+'},'+GLUE+'\n'+js+'</script>\n</body>')
(root/'packed').mkdir(exist_ok=True); (root/'packed/index.html').write_text(page)
used=sorted(set(re.findall(r'assets/([\w.-]+\.(?:webp|mp3))',page)))
print(len(page),'bytes;',len(names),'models inside;',len(used),'files beside it:'); print('\n'.join(used))
