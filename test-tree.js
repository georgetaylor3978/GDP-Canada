const fs = require('fs');
const Papa = require('papaparse');

const content = fs.readFileSync('GDP_CAN_MetaData.csv', 'utf8');
const lines = content.split('\n');
let startIndex = 0;
for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('"Dimension ID","Member Name"')) {
        startIndex = i;
        break;
    }
}

// Extract table string up to next blank line
let tableLines = [];
for (let i = startIndex; i < lines.length; i++) {
    if (lines[i].trim() === '') break;
    tableLines.push(lines[i]);
}

const tableContent = tableLines.join('\n');
const metaResults = Papa.parse(tableContent, { header: true, skipEmptyLines: true });

const dims = metaResults.data.filter(row => row['Dimension ID'] === '4' && row['Member Name']);
console.log(`Found ${dims.length} rows for Dimension 4.`);

let rootIds = [];
let metaNodes = {};

dims.forEach(row => {
    const id = row['Member ID'];
    const parentId = row['Parent Member ID'];
    let name = row['Member Name'];
    let code = row['Classification Code'];
    let fullName = code ? `${name} ${code}` : name;
    
    metaNodes[id] = { id, parentId, name: fullName, children: [] };
});

dims.forEach(row => {
    const id = row['Member ID'];
    const node = metaNodes[id];
    if (node.parentId && metaNodes[node.parentId]) {
        metaNodes[node.parentId].children.push(node);
    } else if (!node.parentId || node.parentId === '') {
        rootIds.push(id);
    }
});

let metadataHierarchy = [];
function traverse(node, depth) {
    let indent = '    '.repeat(depth);
    metadataHierarchy.push({ original: node.name, display: indent + node.name, depth: depth });
    node.children.forEach(child => traverse(child, depth + 1));
}

rootIds.forEach(rn => traverse(metaNodes[rn], 0));
console.log(metadataHierarchy.slice(0, 10).map(m => m.display).join('\n'));
