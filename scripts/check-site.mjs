#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reportPath = path.join(root, "docs/shipsite/changes/video-to-audio/quality-report.md");
const command = "npm run check";
const requiredFiles = [
  "index.html",
  "assets/styles.css",
  "assets/app.js",
  "robots.txt",
  "sitemap.xml",
  "package.json"
];
const requiredPages = [
  ["home", "home"],
  ["convert", "core converter"],
  ["pricing", "pricing"],
  ["legal", "legal"],
  ["contact", "contact"]
];
const requiredRoutes = [""]; // hash views are not real pages; sitemap lists only the homepage until real routes exist
const failures = [];

function read(relativePath) {
  const absolutePath = path.join(root, relativePath);
  if (!fs.existsSync(absolutePath)) {
    failures.push(`Missing required file: ${relativePath}`);
    return "";
  }
  return fs.readFileSync(absolutePath, "utf8");
}

function check(condition, message) {
  if (!condition) failures.push(message);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasRoute(sitemap, route) {
  const expected = route
    ? `https://videotoaudio.site/#/${route}`
    : "https://videotoaudio.site/";
  return sitemap.includes(`<loc>${expected}</loc>`);
}

const packageJson = JSON.parse(read("package.json"));
const html = read("index.html");
const css = read("assets/styles.css");
const app = read("assets/app.js");
const robots = read("robots.txt");
const sitemap = read("sitemap.xml");

check(/^<!doctype html>/i.test(html.trim()), "index.html must declare an HTML5 doctype");
check(/<html\b[^>]*\blang=["'][a-z]{2}(?:-[A-Z]{2})?["']/i.test(html), "index.html must declare a document language");
check(/<h1\b[^>]*>[\s\S]*?<\/h1>/i.test(html), "index.html must contain an H1");
check(/<meta\b[^>]*\bname=["']viewport["'][^>]*\bcontent=["'][^"']+["'][^>]*>/i.test(html), "index.html must contain a non-empty viewport meta tag");
check(/<title\b[^>]*>[\s\S]*?\S[\s\S]*?<\/title>/i.test(html), "index.html must contain a non-empty title");
check(/<meta\b(?=[^>]*\bname=["']description["'])(?=[^>]*\bcontent=["'][^"']+["'])[^>]*>/i.test(html), "index.html must contain a non-empty description meta tag");
check(/<link\b(?=[^>]*\brel=["']canonical["'])(?=[^>]*\bhref=["']https:\/\/videotoaudio\.site\/?["'])[^>]*>/i.test(html), "index.html must contain a site canonical link");
check(/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']assets\/styles\.css["'][^>]*>/i.test(html), "index.html must reference the shared stylesheet assets/styles.css");
check(/<script\b[^>]*\bsrc=["']assets\/app\.js["'][^>]*><\/script>/i.test(html), "index.html must reference assets/app.js");
check(css.trim().length > 0, "assets/styles.css must not be empty");
check(app.includes("buildConverter") && app.includes("download-button") && app.includes("audio-preview"), "assets/app.js must implement converter construction, preview, and download behavior");

for (const [page, label] of requiredPages) {
  const pattern = new RegExp(`<section\\b[^>]*\\bdata-page=["']${escapeRegExp(page)}["'][^>]*>`);
  check(pattern.test(html), `Required ${label} page or section is missing (data-page="${page}")`);
}

check(/<input\b[^>]*\btype=["']file["'][^>]*\baccept=["'][^"']*video[^>]*>/i.test(html), "Core tool is missing a video file input with an accept hint");
check(/<button\b[^>]*\bclass=["'][^"']*\bconvert-button\b[^>']*["'][^>]*>/i.test(html), "Core tool is missing the convert button");
check(/<audio\b[^>]*\bclass=["'][^"']*\baudio-preview\b[^>']*["'][^>]*\bcontrols(?:=["'][^"']*["'])?[^>]*>/i.test(html), "Core tool is missing the audio preview control");
check(/<a\b[^>]*\bclass=["'][^"']*\bdownload-button\b[^>']*["'][^>]*\bdownload(?:=["'][^"']*["'])?[^>]*>/i.test(html), "Core tool is missing the download control");
check(/<div\b[^>]*\bclass=["'][^"']*\bprogress-track\b[^>']*["'][^>]*\brole=["']progressbar["'][^>]*>/i.test(html), "Core tool is missing an accessible progress indicator");
check(/<button\b[^>]*\bclass=["'][^"']*\bcancel-button\b[^>']*["'][^>]*>/i.test(html), "Core tool is missing the cancel control");
check(/<section\b[^>]*\bclass=["'][^"']*\berror-panel\b[^>']*["'][^>]*\brole=["']alert["'][^>]*>/i.test(html), "Core tool is missing an accessible error panel");

check(/User-agent:\s*\*/i.test(robots), "robots.txt must declare a User-agent rule");
check(/Allow:\s*\//i.test(robots), "robots.txt must allow site crawling");
check(/Sitemap:\s*https:\/\/videotoaudio\.site\/sitemap\.xml/i.test(robots), "robots.txt must reference the sitemap");
check(/<urlset\b/i.test(sitemap) && /<\/urlset>/i.test(sitemap), "sitemap.xml must contain a urlset document");
for (const route of requiredRoutes) {
  check(hasRoute(sitemap, route), `sitemap.xml is missing the required route: ${route || "home"}`);
}
check(!/<loc>[^<]*#/.test(sitemap), "sitemap.xml must not list hash URLs");

const version = packageJson.version || "unknown";
const result = failures.length === 0 ? "PASS" : "FAIL";
const failureList = failures.length
  ? `\n## Failures\n\n${failures.map((failure) => `- ${failure}`).join("\n")}\n`
  : "";
const report = `# Video to Audio 首版站点质量报告

- **检查版本：** ${version}
- **执行命令：** \`${command}\`
- **自动化检查结果：** ${result}
- **检查方式：** 无网络、只读仓库快照的确定性静态结构检查

## 检查范围

- 必需静态文件：\`index.html\`、\`assets/styles.css\`、\`assets/app.js\`、\`robots.txt\`、\`sitemap.xml\`。
- 五个必需页面或分区：首页、核心工具页、定价页、法务页、联系页。
- 核心工具控件：视频文件选择、格式设置、转换、进度、取消、错误恢复、音频播放和下载。
- 共享资源引用：首页样式表与站点脚本。
- SEO 元数据：语言、视口、H1、Title、Description 和 Canonical。
- 爬虫文件：\`robots.txt\` 规则及 \`sitemap.xml\` 必需路由。
${failureList}
## 遗留风险与人工复核

- 自动化检查只证明静态结构和关键入口存在，不证明浏览器中的媒体转换成功。
- 媒体转换人工验证仍待复核：选择并上传视频、发起并完成生成、播放输出音频、下载并核对输出文件。
- 首次转换依赖从固定版本 CDN 加载 FFmpeg/WASM 代码；实际网络、浏览器编解码器、内存限制和输出兼容性需要人工验证。
- 可访问性、响应式视口和真实音频内容质量不属于本次静态检查的通过证据。
`;

fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, report, "utf8");

if (failures.length) {
  console.error(`Site quality check failed with ${failures.length} issue(s):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Site quality check passed (${version}).`);
  console.log(`Checked ${requiredFiles.length} required files, ${requiredPages.length} required pages, and ${requiredRoutes.length} sitemap routes.`);
  console.log(`Report: ${path.relative(root, reportPath)}`);
}
