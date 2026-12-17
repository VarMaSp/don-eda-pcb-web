# Third-party notices

- Puter.js: the online assistant loads `https://js.puter.com/v2/` at runtime; it is not bundled in the offline archive. Puter and its model providers are external services governed by their own terms, model availability and account usage limits. Online prompts send the prompt and compact circuit context to those services. Official documentation: https://docs.puter.com/ai/chat/ and https://docs.puter.com/user-pays-model/. No Puter or model-provider endorsement is implied.

- KiCad: GPL-3.0-or-later; external executable, not distributed in this package. https://www.kicad.org/
- Three official KiCad 7.0.11 footprint files are included unchanged under assets/VSp.pretty. Copyright KiCad contributors; CC-BY-SA-4.0 with KiCad library exception. Full distribution notice: assets/KICAD_FOOTPRINT_COPYRIGHT.txt. https://www.kicad.org/libraries/license/
- Analog Devices datasheet is linked, not redistributed. Factual pin mapping and bypass recommendation underpin the TMP36 circuit. No manufacturer endorsement.

Generated PCB placements/routing and custom schematic symbols are original program output. Footprint geometry retains its original attribution and license. No patent-safety or certification claims.

The unified native/server adapters use Python standard-library modules; KiCad, Ollama, kiutils and ngspice are not bundled. React, Three.js, Vite, Tailwind and other npm dependencies retain their respective licenses. JSZip is bundled in public/jszip.min.js under its dual MIT/GPLv3 license; public/JSZip-LICENSE.md includes the notice. Original supplied source is retained for comparison under reference/ and public/legacy/.

## fflate
The bundled archive encoder/decoder uses fflate (MIT license), already used by the Three.js dependency tree. Its license is included in `assets/fflate-LICENSE.txt`. No external ZIP script is required by the active application.

## SparkFun AD8232 Heart Rate Monitor hardware

Source: https://github.com/sparkfun/AD8232_Heart_Rate_Monitor
Hardware license: Creative Commons Attribution-ShareAlike 3.0, https://creativecommons.org/licenses/by-sa/3.0/
The original source and LICENSE.md are included in reference/ad8232. The derived AD8232 reference netlist, footprints and PCB geometry remain under CC BY-SA 3.0. Changes: source Eagle coordinates converted to the ArunaEDA model; source artwork and DNP parts omitted; closed LED jumper represented as an assembled link; board margins expanded; a source via smaller than its drill expanded to a 0.2032 mm annular ring; original polygons omitted; retained tracks/vias plus candidate connections are checked as a draft. No endorsement by SparkFun or Analog Devices is implied. Component bodies and source geometry do not establish qualification.

AD8232 pin mapping source: Analog Devices AD8232 Rev D, Table 4. Datasheet: https://www.analog.com/media/en/technical-documentation/data-sheets/ad8232.pdf
