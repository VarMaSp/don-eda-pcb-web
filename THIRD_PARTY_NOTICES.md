# Third-party materials

This inventory describes the supplied precompiled distribution. It is not a complete
software bill of materials. Exact dependency versions and original bundled notices
must be reconciled against the original frontend source and lockfile before publishing.
Original supplier statements are preserved in licenses/original-distribution-notices.md;
references to absent source paths in that file are not assertions that those files exist.

| Material | Evidence and included notice | Remaining check |
| --- | --- | --- |
| React / React DOM | Bundle version string 19.3.0; licenses/react-LICENSE.txt | Confirm exact dependency release and original notice |
| Three.js | 3D bundle; licenses/three-LICENSE.txt | Exact version from lockfile |
| Lucide icons | Icon factory/names in bundles; licenses/lucide-LICENSE.txt | Exact version from lockfile |
| fflate | Original distribution notice; licenses/fflate-LICENSE.txt | Confirm version and bundled code mapping |
| Noble hashes/ciphers | Crypto implementation signatures in bundle; upstream notices in licenses/ | Confirm package identities and versions from source |
| JSZip | dist/jszip.min.js, dist/JSZip-LICENSE.md; legacy copy retains its notice | Confirm dependency inventory against source |
| KiCad library geometry | Original distribution attributes geometry to KiCad 7.0.11; licenses/KiCad-library-LICENSE.md provides upstream library notice | Recover original geometry files and original attribution |
| SparkFun AD8232 hardware | Source URL and source hashes embedded in bundle; licenses/sparkfun-AD8232-LICENSE.md | Recover exact original design files and retained attribution |
| Antmicro Jetson Orin baseboard | reference/gpu-carrier archive includes LICENSE and README; extracted notice licenses/Antmicro-Orin-LICENSE.txt | Retain archive attribution when redistributing |

Downloaded notice URLs and SHA-256 hashes are recorded in licenses/provenance.json.
Upstream current notices do not prove the exact versions embedded in the supplied build.

The AD8232-derived reference remains attributed to SparkFun's AD8232 Heart Rate Monitor:
https://github.com/sparkfun/AD8232_Heart_Rate_Monitor . The supplied original notice
records converted Eagle coordinates, omitted artwork/DNP parts/polygons, an assembled
LED jumper, enlarged margins, and a via annular-ring correction. No endorsement is implied.

Puter.js is loaded on demand from https://js.puter.com/v2/ for the online assistant.
Online prompts/circuit context go to that service under its own terms; no online account
or AI request was exercised in this acceptance pass. KiCad and Ollama are external
executables/services and are not bundled. Datasheet links are references, not certification.

First-party application ownership and redistribution permissions have not been supplied;
this work does not assign a new license to the original application.
