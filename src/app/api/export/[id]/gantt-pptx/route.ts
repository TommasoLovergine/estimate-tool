import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";

const NS_SLIDE        = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide";
const NS_IMAGE        = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
const NS_SLIDE_LAYOUT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout";
const PRES_CT         = "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";
const SLIDE_CT        = "application/vnd.openxmlformats-officedocument.presentationml.slide+xml";

function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function getMaxRelId(xml: string): number {
  const ms = [...xml.matchAll(/Id="rId(\d+)"/g)];
  return ms.length ? Math.max(...ms.map((m) => parseInt(m[1]))) : 0;
}
function getMaxSldId(xml: string): number {
  const ms = [...xml.matchAll(/p:sldId[^>]+id="(\d+)"/g)];
  return ms.length ? Math.max(255, ...ms.map((m) => parseInt(m[1]))) : 255;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireEstimateAccess(id, "view");
  if (auth instanceof NextResponse) return auth;
  const { imageBase64 } = (await req.json()) as { imageBase64: string };

  const estimate = await prisma.estimate.findUnique({
    where: { id },
    select: { name: true, client: true },
  });
  if (!estimate) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // This export injects a slide into a .potx template — supply your own via
  // GANTT_PPTX_TEMPLATE_PATH (relative to the project root, defaults to Templates/template.potx).
  // None is bundled with this repo since PowerPoint templates are typically org-branded assets.
  const tplPath = join(process.cwd(), process.env.GANTT_PPTX_TEMPLATE_PATH ?? "Templates/template.potx");
  if (!existsSync(tplPath)) {
    return NextResponse.json(
      {
        error:
          "No PPTX template found. Place a .potx file at Templates/template.potx, or set GANTT_PPTX_TEMPLATE_PATH.",
      },
      { status: 501 }
    );
  }
  const tplBuffer = readFileSync(tplPath);
  const zip = await JSZip.loadAsync(tplBuffer);

  // ── Parse existing structure ────────────────────────────────────────────────
  const presFile = zip.file("ppt/presentation.xml")!;
  let presXml = await presFile.async("text");

  const presRelsFile = zip.file("ppt/_rels/presentation.xml.rels")!;
  let presRelsXml = await presRelsFile.async("text");

  const ctFile = zip.file("[Content_Types].xml")!;
  let ctXml = await ctFile.async("text");

  // ── Remove existing slides from template ───────────────────────────────────
  // Find slide relationships (match both attribute orderings)
  const existingSlides: { id: string; target: string }[] = [];
  for (const m of [
    ...presRelsXml.matchAll(/<Relationship\s[^>]*?Id="([^"]+)"[^>]*?Type="[^"]*\/slide"[^>]*?Target="([^"]+)"[^>]*?\/?>/gs),
    ...presRelsXml.matchAll(/<Relationship\s[^>]*?Target="([^"]+)"[^>]*?Type="[^"]*\/slide"[^>]*?Id="([^"]+)"[^>]*?\/?>/gs),
  ]) {
    const relId = m[1].startsWith("rId") ? m[1] : m[2];
    const target = m[1].startsWith("rId") ? m[2] : m[1];
    if (!existingSlides.find((s) => s.id === relId)) {
      existingSlides.push({ id: relId, target });
    }
  }

  for (const s of existingSlides) {
    const slidePath = `ppt/${s.target}`;
    const parts = slidePath.split("/");
    const slideFile = parts.pop()!;
    const slideDir = parts.join("/");
    zip.remove(slidePath);
    const relsPath = `${slideDir}/_rels/${slideFile}.rels`;
    if (zip.file(relsPath)) zip.remove(relsPath);
  }

  // Clear slide relationships from presentation rels
  presRelsXml = presRelsXml.replace(
    /<Relationship\s[^>]*?Type="[^"]*\/slide"[^>]*?\/>/gs,
    "",
  );

  // Clear sldIdLst in presentation.xml
  presXml = presXml
    .replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/g, "<p:sldIdLst/>")
    .replace(/(<p:sldIdLst\/>[\s\S]*?)<p:sldIdLst\/>/g, "$1"); // dedup

  // ── Find a slide layout in the template ────────────────────────────────────
  const layoutPaths = Object.keys(zip.files)
    .filter((p) => p.startsWith("ppt/slideLayouts/") && p.endsWith(".xml") && !p.includes("_rels"))
    .sort();

  let chosenLayout = layoutPaths[0] ?? "ppt/slideLayouts/slideLayout1.xml";
  for (const p of layoutPaths) {
    const f = zip.file(p);
    if (!f) continue;
    const c = await f.async("text");
    if (c.includes('type="blank"') || c.includes('name="Blank"')) {
      chosenLayout = p;
      break;
    }
  }
  const layoutRelPath = "../" + chosenLayout.replace("ppt/", "");

  // ── Slide dimensions from template ─────────────────────────────────────────
  const szM = presXml.match(/sldSz[^>]+cx="(\d+)"[^>]+cy="(\d+)"/);
  const SW = szM ? parseInt(szM[1]) : 12192000;
  const SH = szM ? parseInt(szM[2]) : 6858000;

  // ── Build slide XML ────────────────────────────────────────────────────────
  const MARGIN  = 457200;           // 0.5 inch in EMU
  const TITLE_H = 685800;           // 0.75 inch
  const IMG_Y   = MARGIN + TITLE_H + 228600;
  const IMG_W   = SW - 2 * MARGIN;
  const IMG_H   = SH - IMG_Y - MARGIN;

  const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
       xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr>
        <p:cNvPr id="1" name=""/>
        <p:cNvGrpSpPr/>
        <p:nvPr/>
      </p:nvGrpSpPr>
      <p:grpSpPr>
        <a:xfrm>
          <a:off x="0" y="0"/>
          <a:ext cx="0" cy="0"/>
          <a:chOff x="0" y="0"/>
          <a:chExt cx="0" cy="0"/>
        </a:xfrm>
      </p:grpSpPr>
      <p:sp>
        <p:nvSpPr>
          <p:cNvPr id="2" name="Title"/>
          <p:cNvSpPr txBox="1"/>
          <p:nvPr/>
        </p:nvSpPr>
        <p:spPr>
          <a:xfrm>
            <a:off x="${MARGIN}" y="${MARGIN}"/>
            <a:ext cx="${IMG_W}" cy="${TITLE_H}"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
        </p:spPr>
        <p:txBody>
          <a:bodyPr anchor="ctr"/>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="it-IT" sz="2000" b="1" dirty="0">
                <a:solidFill><a:srgbClr val="1E293B"/></a:solidFill>
              </a:rPr>
              <a:t>${escapeXml(estimate.name)} — Gantt</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      <p:pic>
        <p:nvPicPr>
          <p:cNvPr id="3" name="GanttChart"/>
          <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
          <p:nvPr/>
        </p:nvPicPr>
        <p:blipFill>
          <a:blip r:embed="rId2"/>
          <a:stretch><a:fillRect/></a:stretch>
        </p:blipFill>
        <p:spPr>
          <a:xfrm>
            <a:off x="${MARGIN}" y="${IMG_Y}"/>
            <a:ext cx="${IMG_W}" cy="${IMG_H}"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
      </p:pic>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

  const slideRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="${NS_SLIDE_LAYOUT}" Target="${layoutRelPath}"/>
  <Relationship Id="rId2" Type="${NS_IMAGE}" Target="../media/gantt_export.png"/>
</Relationships>`;

  // ── Add files to ZIP ────────────────────────────────────────────────────────
  zip.file("ppt/slides/slide1.xml", slideXml);
  zip.file("ppt/slides/_rels/slide1.xml.rels", slideRelsXml);
  zip.file("ppt/media/gantt_export.png", Buffer.from(imageBase64, "base64"));

  // ── Update presentation rels ───────────────────────────────────────────────
  const newRelId = `rId${getMaxRelId(presRelsXml) + 1}`;
  presRelsXml = presRelsXml.replace(
    "</Relationships>",
    `  <Relationship Id="${newRelId}" Type="${NS_SLIDE}" Target="slides/slide1.xml"/>
</Relationships>`,
  );
  zip.file("ppt/_rels/presentation.xml.rels", presRelsXml);

  // ── Update presentation.xml ────────────────────────────────────────────────
  const newSldId = getMaxSldId(presXml) + 1;
  presXml = presXml.replace(
    "<p:sldIdLst/>",
    `<p:sldIdLst><p:sldId id="${newSldId}" r:id="${newRelId}"/></p:sldIdLst>`,
  );
  zip.file("ppt/presentation.xml", presXml);

  // ── Update Content Types ───────────────────────────────────────────────────
  // Convert from template (.potx) to presentation (.pptx)
  ctXml = ctXml
    .replace(
      /ContentType="application\/vnd\.openxmlformats-officedocument\.presentationml\.template\.main\+xml"/g,
      `ContentType="${PRES_CT}"`,
    )
    // Remove any existing slide content type overrides
    .replace(/<Override[^>]+PartName="\/ppt\/slides\/[^"]*"[^/]*\/>/g, "");

  // Add png default if missing, then add our slide
  if (!ctXml.includes('Extension="png"')) {
    ctXml = ctXml.replace("</Types>", `  <Default Extension="png" ContentType="image/png"/>\n</Types>`);
  }
  ctXml = ctXml.replace(
    "</Types>",
    `  <Override PartName="/ppt/slides/slide1.xml" ContentType="${SLIDE_CT}"/>\n</Types>`,
  );
  zip.file("[Content_Types].xml", ctXml);

  // ── Generate output ────────────────────────────────────────────────────────
  const pptxBuffer = await zip.generateAsync({
    type: "arraybuffer",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });

  const filename = `${estimate.name.replace(/[^a-z0-9]/gi, "_")}_gantt.pptx`;
  return new NextResponse(pptxBuffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
