// State
let rawData = [];
let uniqueIndustries = [];
let uniqueDates = [];
let gdpChart = null;
let currentSettings = {
    industries: [],
    startDate: '',
    endDate: '',
    isLogScale: false
};
let metadataHierarchy = [];

const formatCurrency = (val) => {
    const realVal = val * 1000000; // Stats Can values are usually in millions
    if (realVal >= 1e12) return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 2 }).format(realVal / 1e12) + ' Trillion';
    if (realVal >= 1e9) return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 2 }).format(realVal / 1e9) + ' Billion';
    return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 2 }).format(realVal / 1e6) + ' Million';
};

// Initialization
$(document).ready(function() {
    // Hide the main content initially
    $('.dashboard-container > section').css('opacity', 0);

    let metaNodes = {};

    fetch('GDP_CAN_MetaData.csv')
    .then(response => response.text())
    .then(content => {
        const lines = content.split('\n');
        let startIndex = 0;
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].includes('"Dimension ID","Member Name"')) {
                startIndex = i;
                break;
            }
        }
        
        let tableLines = [];
        for (let i = startIndex; i < lines.length; i++) {
            if (lines[i].trim() === '') break;
            tableLines.push(lines[i]);
        }
        
        const tableContent = tableLines.join('\n');
        const metaResults = Papa.parse(tableContent, { header: true, skipEmptyLines: true });
        
        const dims = metaResults.data.filter(row => String(row['Dimension ID']) === '4' && row['Member Name']);
        let rootIds = [];
        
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
        
        metadataHierarchy = [];
        function traverse(node, depth) {
            let indent = '\u00A0\u00A0\u00A0\u00A0'.repeat(depth);
            metadataHierarchy.push({ original: node.name, display: indent + node.name, depth: depth });
            node.children.forEach(child => traverse(child, depth + 1));
        }
        
        rootIds.forEach(rn => traverse(metaNodes[rn], 0));

        // Load actual dataSet
        Papa.parse('GDP_CAN_dataSet.csv', {
            download: true,
            header: true,
            skipEmptyLines: true,
            complete: function(results) {
                    rawData = results.data.filter(d => d['VALUE'] && d['North American Industry Classification System (NAICS)'] && d['REF_DATE']);
                    processData();
                    
                    $('#loader').fadeOut(300, function() {
                        $('.dashboard-container > section').css('opacity', 1);
                    });
                },
                error: function(err) {
                    console.error('Error parsing CSV:', err);
                    $('#loader p').text('Failed to load data.');
                }
            });
    })
    .catch(err => {
        console.error('Error fetching metadata:', err);
        $('#loader p').text('Failed to load metadata.');
    });

    // Select2 Initialization
    $('#industry-select').select2({
        placeholder: "Select industries...",
        width: '100%',
        templateResult: function(data) {
            if (!data.id) return data.text;
            return $('<span></span>').text(data.text);
        }
    });

    // Event Listeners
    $('#industry-select').on('change', function() {
        currentSettings.industries = $(this).val() || [];
        updateDashboard();
    });

    $('#start-date, #end-date').on('change', function() {
        // Clear preset buttons
        $('.preset-btn').removeClass('active');
        updateDashboard();
    });

    $('.preset-btn').on('click', function() {
        $('.preset-btn').removeClass('active');
        $(this).addClass('active');
        
        const years = $(this).data('years');
        if (uniqueDates.length > 0) {
            const latestDateStr = uniqueDates[uniqueDates.length - 1]; // e.g. "2025-12"
            $('#end-date').val(latestDateStr);

            if (years === 'all') {
                $('#start-date').val(uniqueDates[0]);
            } else {
                const latestDate = new Date(latestDateStr);
                const startDate = new Date(latestDate.getFullYear() - parseInt(years), latestDate.getMonth(), 1);
                
                let startMonth = (startDate.getMonth() + 1).toString().padStart(2, '0');
                $('#start-date').val(`${startDate.getFullYear()}-${startMonth}`);
            }
            updateDashboard();
        }
    });

    $('#toggle-scale').on('click', function() {
        currentSettings.isLogScale = !currentSettings.isLogScale;
        if (gdpChart) {
            gdpChart.options.scales.y.type = currentSettings.isLogScale ? 'logarithmic' : 'linear';
            gdpChart.update();
        }
    });
});

function processData() {
    console.log("processData called. metadataHierarchy length:", metadataHierarchy ? metadataHierarchy.length : 'undefined');
    const industriesSet = new Set();
    const datesSet = new Set();

    rawData.forEach(row => {
        let ind = row['North American Industry Classification System (NAICS)'];
        industriesSet.add(ind);
        datesSet.add(row['REF_DATE']);
    });

    uniqueDates = Array.from(datesSet).sort();

    // Sort industries according to metadata hierarchy
    uniqueIndustries = [];
    const selectEl = $('#industry-select');
    selectEl.empty();
    
    if (metadataHierarchy && metadataHierarchy.length > 0) {
        console.log("Using metadata strict order. Items matching dataset:");
        // Use the strict order from metadata
        metadataHierarchy.forEach(item => {
            if (industriesSet.has(item.original)) {
                uniqueIndustries.push(item.original);
                const option = new Option(item.display, item.original, false, false);
                selectEl.append(option);
            }
        });
        console.log("Matched industries mapped:", uniqueIndustries.length);
    } else {
        console.log("Fallback triggered! metadataHierarchy is empty!");
        // Fallback if metadata fails
        uniqueIndustries = Array.from(industriesSet).sort();
        uniqueIndustries.forEach(ind => {
            const option = new Option(ind, ind, false, false);
            selectEl.append(option);
        });
    }

    // Set Default Selections
    let defaultInds = [];
    if (uniqueIndustries.includes('All industries [T001]')) {
        defaultInds.push('All industries [T001]');
    } else if (uniqueIndustries.length > 0) {
        defaultInds = [uniqueIndustries[0]];
    }
    
    currentSettings.industries = defaultInds;
    selectEl.val(defaultInds).trigger('change.select2');

    // Set Date Bounds
    $('#start-date').attr('min', uniqueDates[0]);
    $('#start-date').attr('max', uniqueDates[uniqueDates.length - 1]);
    $('#end-date').attr('min', uniqueDates[0]);
    $('#end-date').attr('max', uniqueDates[uniqueDates.length - 1]);
    
    // Set 5Y default
    $('.preset-btn[data-years="5"]').click();
}

function updateDashboard() {
    let sDate = $('#start-date').val();
    let eDate = $('#end-date').val();
    
    // Fallbacks if empty
    if (!sDate) sDate = uniqueDates[0];
    if (!eDate) eDate = uniqueDates[uniqueDates.length - 1];
    
    currentSettings.startDate = sDate;
    currentSettings.endDate = eDate;

    // Filter Data by Date
    const startIdx = uniqueDates.indexOf(sDate) !== -1 ? uniqueDates.indexOf(sDate) : 0;
    const endIdx = uniqueDates.indexOf(eDate) !== -1 ? uniqueDates.indexOf(eDate) : uniqueDates.length - 1;
    const filteredDates = uniqueDates.slice(startIdx, endIdx + 1);

    // Prepare chart datasets
    const datasets = [];
    
    const colorPalette = [
        '#58a6ff', '#3fb950', '#d29922', '#f85149', '#a371f7',
        '#2ea043', '#db6d28', '#8957e5', '#ff7b72', '#79c0ff'
    ];

    let latestTotal = 0;
    let sumTotal = 0;
    let maxVal = -Infinity;
    let maxDate = '';
    let dataCountForAvg = 0;
    
    let previousTotalVal = 0;

    currentSettings.industries.forEach((ind, i) => {
        const indData = rawData.filter(d => d['North American Industry Classification System (NAICS)'] === ind);
        
        // Map data linearly according to filtered dates
        const mappedData = filteredDates.map(date => {
            const found = indData.find(d => d['REF_DATE'] === date);
            const val = found ? parseFloat(found['VALUE']) : null;
            return val;
        });

        // Metrics logic (For the primary/most recently added industry or total)
        const lastValIndex = mappedData.length - 1;
        if (mappedData[lastValIndex]) {
            latestTotal += mappedData[lastValIndex];
        }
        
        if (mappedData.length > 1 && mappedData[lastValIndex - 12]) {
             // Let's do Year over Year diff using index-12 if possible
            previousTotalVal += mappedData[lastValIndex - 12] || mappedData[lastValIndex - 1]; 
        }

        mappedData.forEach((val, idx) => {
            if (val !== null) {
                sumTotal += val;
                dataCountForAvg++;
                if (val > maxVal) {
                    maxVal = val;
                    maxDate = filteredDates[idx];
                }
            }
        });

        datasets.push({
            label: ind,
            data: mappedData,
            borderColor: colorPalette[i % colorPalette.length],
            backgroundColor: 'transparent',
            borderWidth: 2,
            pointRadius: 0,
            pointHitRadius: 10,
            pointHoverRadius: 4,
            tension: 0.2 // Smooth curves
        });
    });

    const lastDate = filteredDates[filteredDates.length - 1];
    let allIndustriesVal = 0;
    const allIndRecord = rawData.find(d => d['North American Industry Classification System (NAICS)'] === 'All industries [T001]' && d['REF_DATE'] === lastDate);
    if (allIndRecord) {
        allIndustriesVal = parseFloat(allIndRecord['VALUE']);
    }
    
    let pctTotal = 0;
    if (allIndustriesVal > 0) {
        pctTotal = (latestTotal / allIndustriesVal) * 100;
    }

    updateChart(filteredDates, datasets);
    updateKPIs(latestTotal, previousTotalVal, pctTotal, maxVal, maxDate);
}

function updateChart(labels, datasets) {
    const ctx = document.getElementById('gdpChart').getContext('2d');
    
    if (gdpChart) {
        gdpChart.data.labels = labels;
        gdpChart.data.datasets = datasets;
        gdpChart.update();
    } else {
        Chart.defaults.color = '#8b949e';
        Chart.defaults.font.family = 'Inter';
        
        gdpChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: 'index',
                    intersect: false,
                },
                plugins: {
                    legend: {
                        position: 'top',
                        labels: {
                            boxWidth: 12,
                            usePointStyle: true,
                            color: '#e6edf3'
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(22, 27, 34, 0.9)',
                        titleColor: '#e6edf3',
                        bodyColor: '#e6edf3',
                        borderColor: 'rgba(88, 166, 255, 0.3)',
                        borderWidth: 1,
                        padding: 10,
                        callbacks: {
                            label: function(context) {
                                let label = context.dataset.label || '';
                                if (label) {
                                    label += ': ';
                                }
                                if (context.parsed.y !== null) {
                                    label += formatCurrency(context.parsed.y);
                                }
                                return label;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: {
                            color: 'rgba(255, 255, 255, 0.05)',
                            drawBorder: false
                        },
                        ticks: {
                            maxTicksLimit: 12
                        }
                    },
                    y: {
                        type: currentSettings.isLogScale ? 'logarithmic' : 'linear',
                        grid: {
                            color: 'rgba(255, 255, 255, 0.05)',
                            drawBorder: false
                        },
                        ticks: {
                            callback: function(value) {
                                return new Intl.NumberFormat('en-CA', { notation: 'compact', compactDisplay: 'short' }).format(value * 1000000);
                            }
                        }
                    }
                }
            }
        });
    }
}

function updateKPIs(latest, prev, pctTotal, max, maxD) {
    if (currentSettings.industries.length === 0) {
        $('#kpi-latest-val').text('--');
        $('#kpi-latest-diff').text('--').removeClass('positive negative');
        $('#kpi-avg-val').text('--');
        $('#kpi-max-val').text('--');
        $('#kpi-max-date').text('--');
        return;
    }

    // Latest
    $('#kpi-latest-val').text(formatCurrency(latest));
    
    // Diff logic
    if (prev > 0) {
        let diff = latest - prev;
        let pct = (diff / prev) * 100;
        let prefix = diff >= 0 ? '+' : '';
        let cls = diff >= 0 ? 'positive' : 'negative';
        
        $('#kpi-latest-diff')
            .text(`${prefix}${formatCurrency(diff)} (${prefix}${pct.toFixed(2)}% YoY / Period)`)
            .removeClass('positive negative')
            .addClass(cls);
    } else {
        $('#kpi-latest-diff').text('--').removeClass('positive negative');
    }

    // Pct Total
    if (pctTotal > 0) {
        $('#kpi-pct-val').text(pctTotal.toFixed(2) + '%');
    } else {
        $('#kpi-pct-val').text('--');
    }

    // Max
    if (max !== -Infinity) {
        $('#kpi-max-val').text(formatCurrency(max));
        $('#kpi-max-date').text('Occurred: ' + (maxD || '--'));
    } else {
        $('#kpi-max-val').text('--');
        $('#kpi-max-date').text('--');
    }
}
