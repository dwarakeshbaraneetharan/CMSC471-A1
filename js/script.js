// =====================================================================
//  CONSTANTS
// =====================================================================

const STATE_NAMES = {
    AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',
    CO:'Colorado',CT:'Connecticut',DE:'Delaware',FL:'Florida',GA:'Georgia',
    GU:'Guam',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',
    KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',
    MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',
    MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',
    NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',
    ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',
    PR:'Puerto Rico',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',
    TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',
    VI:'US Virgin Islands',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',
    WY:'Wyoming',MP:'N. Mariana Islands'
};

const CANADIAN = ['AB','BC','MB','NB','NL','NS','NT','ON','PE','QC'];

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun',
                'Jul','Aug','Sep','Oct','Nov','Dec'];

const METRIC_LABELS = {
    TAVG: 'Avg Temperature (°F)',
    TMAX: 'Max Temperature (°F)',
    TMIN: 'Min Temperature (°F)',
    PRCP: 'Precipitation (in)',
    SNOW: 'Snowfall (in)',
    SNWD: 'Snow Depth (in)',
    AWND: 'Wind Speed (mph)'
};

const T = 600;

// =====================================================================
//  GLOBAL STATE
// =====================================================================

let allData       = [];
let selectedState = null;
let selectedMetric = 'TAVG';
let sortMethod     = 'temp';

// =====================================================================
//  DIMENSIONS
// =====================================================================

const margin  = { top: 70, right: 30, bottom: 10, left: 55 };
const width   = 720;
const cellH   = 12;

const lm = { top: 50, right: 30, bottom: 50, left: 60 };
const lineH = 280;

// =====================================================================
//  SVG / SCALE REFERENCES
// =====================================================================

let heatSvg, mainG, cellGroup;
let lineSvg, lineG;
let xScaleHeat, yScaleHeat, colorScale;
let xScaleLine, yScaleLine;
let brushBehavior;

// =====================================================================
//  INIT
// =====================================================================

function init() {
    d3.csv('./data/weather_monthly.csv', d => ({
        state:     d.state,
        month:     +d.month,
        latitude:  d.latitude  !== '' ? +d.latitude  : null,
        TMIN:      d.TMIN      !== '' ? +d.TMIN      : null,
        TMAX:      d.TMAX      !== '' ? +d.TMAX      : null,
        TAVG:      d.TAVG      !== '' ? +d.TAVG      : null,
        AWND:      d.AWND      !== '' ? +d.AWND      : null,
        PRCP:      d.PRCP      !== '' ? +d.PRCP      : null,
        SNOW:      d.SNOW      !== '' ? +d.SNOW      : null,
        SNWD:      d.SNWD      !== '' ? +d.SNWD      : null
    }))
    .then(data => {
        allData = data.filter(d => !CANADIAN.includes(d.state));
        setupControls();
        buildHeatmap();
        buildLineChart();
    })
    .catch(err => console.error('Error loading data:', err));
}

window.addEventListener('load', init);

// =====================================================================
//  CONTROLS
// =====================================================================

function setupControls() {
    const metrics = Object.keys(METRIC_LABELS);

    d3.select('#metricSelect')
        .selectAll('option')
        .data(metrics)
        .enter()
        .append('option')
        .attr('value', d => d)
        .text(d => METRIC_LABELS[d]);

    d3.select('#metricSelect')
        .property('value', selectedMetric)
        .on('change', function () {
            selectedMetric = this.value;
            updateHeatmap();
        });

    d3.select('#sortSelect')
        .on('change', function () {
            sortMethod = this.value;
            updateSort();
        });

    d3.select('#resetBtn').on('click', resetSelection);
}

// =====================================================================
//  STATE SORTING
// =====================================================================

function getSortedStates() {
    const avgMap = {}, latMap = {};

    allData.forEach(d => {
        if (!avgMap[d.state]) { avgMap[d.state] = []; latMap[d.state] = d.latitude; }
        if (d.TAVG !== null) avgMap[d.state].push(d.TAVG);
    });

    let states = Object.keys(avgMap);

    if (sortMethod === 'temp') {
        states.sort((a, b) => (d3.mean(avgMap[b]) || 0) - (d3.mean(avgMap[a]) || 0));
    } else if (sortMethod === 'alpha') {
        states.sort();
    } else {
        states.sort((a, b) => (latMap[b] || 0) - (latMap[a] || 0));
    }
    return states;
}

// =====================================================================
//  HEATMAP - build
// =====================================================================

function buildHeatmap() {
    const states = getSortedStates();
    const heatH  = states.length * cellH;

    heatSvg = d3.select('#heatmap')
        .append('svg')
        .attr('width',  width + margin.left + margin.right)
        .attr('height', heatH + margin.top + margin.bottom);

    heatSvg.append('defs').append('linearGradient').attr('id', 'heat-grad');

    mainG = heatSvg.append('g')
        .attr('transform', `translate(${margin.left},${margin.top})`);

    xScaleHeat = d3.scaleBand()
        .domain(d3.range(1, 13))
        .range([0, width])
        .padding(0.05);

    yScaleHeat = d3.scaleBand()
        .domain(states)
        .range([0, heatH])
        .padding(0.08);

    mainG.append('g')
        .attr('class', 'x-axis heat-x')
        .call(d3.axisTop(xScaleHeat).tickSize(0).tickFormat(d => MONTHS[d - 1]));

    cellGroup = mainG.append('g');

    cellGroup.append('g')
        .attr('class', 'y-axis heat-y')
        .call(d3.axisLeft(yScaleHeat).tickSize(0))
        .selectAll('text').style('font-size', '10px');

    updateHeatmap();
    updateLegend();
}

// =====================================================================
//  HEATMAP - color scale
// =====================================================================

function getColorScale() {
    const vals = allData.filter(d => d[selectedMetric] !== null).map(d => d[selectedMetric]);
    const [lo, hi] = d3.extent(vals);

    if (['TAVG','TMAX','TMIN'].includes(selectedMetric)) {
        return d3.scaleSequential().domain([hi, lo]).interpolator(d3.interpolateRdYlBu);
    }
    if (['PRCP','SNOW','SNWD'].includes(selectedMetric)) {
        return d3.scaleSequential().domain([lo, hi]).interpolator(d3.interpolateBlues);
    }
    return d3.scaleSequential().domain([lo, hi]).interpolator(d3.interpolateYlGn);
}

// =====================================================================
//  HEATMAP - update cells
// =====================================================================

function updateHeatmap() {
    colorScale = getColorScale();
    const filtered = allData.filter(d => d[selectedMetric] !== null);

    cellGroup.selectAll('.cell')
        .data(filtered, d => `${d.state}-${d.month}`)
        .join(
            function (enter) {
                return enter.append('rect')
                    .attr('class', 'cell')
                    .attr('x',      d => xScaleHeat(d.month))
                    .attr('y',      d => yScaleHeat(d.state))
                    .attr('width',  xScaleHeat.bandwidth())
                    .attr('height', yScaleHeat.bandwidth())
                    .attr('rx', 2)
                    .style('fill', d => colorScale(d[selectedMetric]))
                    .on('mouseover', onCellHover)
                    .on('mousemove', onCellMove)
                    .on('mouseout',  onCellOut)
                    .on('click',     onCellClick);
            },
            function (update) {
                return update.transition().duration(T)
                    .style('fill', d => colorScale(d[selectedMetric]));
            },
            function (exit) { exit.remove(); }
        );

    updateLegend();
}

// =====================================================================
//  HEATMAP - re-sort
// =====================================================================

function updateSort() {
    const states = getSortedStates();
    const heatH  = states.length * cellH;

    yScaleHeat.domain(states).range([0, heatH]);

    cellGroup.selectAll('.cell')
        .transition().duration(T)
        .attr('y', d => yScaleHeat(d.state));

    cellGroup.select('.heat-y')
        .transition().duration(T)
        .call(d3.axisLeft(yScaleHeat).tickSize(0));
}

// =====================================================================
//  HEATMAP - color legend
// =====================================================================

function updateLegend() {
    mainG.selectAll('.legend-g').remove();

    const lw = 200, lh = 10;
    const lg = mainG.append('g')
        .attr('class', 'legend-g')
        .attr('transform', `translate(${width - lw},${-margin.top + 10})`);

    const grad = heatSvg.select('#heat-grad');
    grad.selectAll('stop').remove();

    const domain = colorScale.domain();
    for (let i = 0; i < 10; i++) {
        const frac = i / 9;
        const val  = domain[0] + frac * (domain[1] - domain[0]);
        grad.append('stop')
            .attr('offset', `${frac * 100}%`)
            .attr('stop-color', colorScale(val));
    }

    lg.append('rect').attr('width', lw).attr('height', lh).attr('rx', 3)
        .style('fill', 'url(#heat-grad)');

    lg.append('text').attr('class', 'legend-label')
        .attr('y', lh + 13).text(domain[0].toFixed(1));

    lg.append('text').attr('class', 'legend-label')
        .attr('x', lw).attr('y', lh + 13)
        .attr('text-anchor', 'end').text(domain[1].toFixed(1));

    lg.append('text').attr('class', 'legend-label')
        .attr('x', lw / 2).attr('y', -4)
        .attr('text-anchor', 'middle')
        .style('font-weight', '600').text(METRIC_LABELS[selectedMetric]);
}

// =====================================================================
//  LINE CHART - build
// =====================================================================

function buildLineChart() {
    lineSvg = d3.select('#detail')
        .append('svg')
        .attr('width',  width + lm.left + lm.right)
        .attr('height', lineH + lm.top + lm.bottom);

    lineG = lineSvg.append('g')
        .attr('transform', `translate(${lm.left},${lm.top})`);

    xScaleLine = d3.scalePoint()
        .domain(d3.range(1, 13))
        .range([0, width])
        .padding(0.5);

    yScaleLine = d3.scaleLinear()
        .domain([0, 100])
        .range([lineH, 0]);

    lineG.append('g').attr('class', 'grid')
        .call(d3.axisLeft(yScaleLine).tickSize(-width).tickFormat(''));

    lineG.append('g').attr('class', 'x-axis line-x')
        .attr('transform', `translate(0,${lineH})`)
        .call(d3.axisBottom(xScaleLine).tickFormat(d => MONTHS[d - 1]));

    lineG.append('g').attr('class', 'y-axis line-y')
        .call(d3.axisLeft(yScaleLine));

    lineG.append('text').attr('class', 'axis-label')
        .attr('x', width / 2).attr('y', lineH + 42)
        .attr('text-anchor', 'middle').text('Month');

    lineG.append('text').attr('class', 'axis-label')
        .attr('transform', 'rotate(-90)')
        .attr('x', -lineH / 2).attr('y', -42)
        .attr('text-anchor', 'middle').text('Temperature (°F)');

    brushBehavior = d3.brushX()
        .extent([[0, 0], [width, lineH]])
        .on('brush end', onBrush);

    lineG.append('g').attr('class', 'brush').call(brushBehavior);

    lineG.append('text').attr('class', 'placeholder')
        .attr('x', width / 2).attr('y', lineH / 2)
        .attr('text-anchor', 'middle')
        .style('fill', '#aaa').style('font-size', '15px')
        .text('Click a state in the heatmap to see its temperature profile');
}

// =====================================================================
//  LINE CHART - update
// =====================================================================

function updateLineChart() {
    if (!selectedState) return;

    lineG.selectAll('.placeholder').remove();

    const sd = allData
        .filter(d => d.state === selectedState && d.TAVG !== null)
        .sort((a, b) => a.month - b.month);

    if (sd.length === 0) return;

    const minT = d3.min(sd, d => d.TMIN !== null ? d.TMIN : d.TAVG);
    const maxT = d3.max(sd, d => d.TMAX !== null ? d.TMAX : d.TAVG);
    const pad  = Math.max((maxT - minT) * 0.15, 5);
    yScaleLine.domain([minT - pad, maxT + pad]);

    lineG.select('.line-y').transition().duration(T)
        .call(d3.axisLeft(yScaleLine));

    lineG.select('.grid').transition().duration(T)
        .call(d3.axisLeft(yScaleLine).tickSize(-width).tickFormat(''));

    // Temperature range area
    const areaData = sd.filter(d => d.TMIN !== null && d.TMAX !== null);
    const areaGen = d3.area()
        .x(d => xScaleLine(d.month))
        .y0(d => yScaleLine(d.TMIN))
        .y1(d => yScaleLine(d.TMAX))
        .curve(d3.curveMonotoneX);

    lineG.selectAll('.temp-area')
        .data([areaData])
        .join(
            enter => enter.append('path').attr('class', 'temp-area'),
            update => update,
            exit => exit.remove()
        )
        .transition().duration(T)
        .attr('d', areaGen)
        .style('fill', 'steelblue').style('opacity', 0.15);

    // TMIN / TMAX dashed lines
    const mkLine = metric => d3.line()
        .x(d => xScaleLine(d.month))
        .y(d => yScaleLine(d[metric]))
        .curve(d3.curveMonotoneX);

    ['TMIN', 'TMAX'].forEach(metric => {
        const ld = sd.filter(d => d[metric] !== null);
        lineG.selectAll(`.${metric}-line`)
            .data([ld])
            .join(
                enter => enter.append('path').attr('class', `${metric}-line temp-path`),
                update => update,
                exit => exit.remove()
            )
            .transition().duration(T)
            .attr('d', mkLine(metric))
            .style('fill', 'none')
            .style('stroke', metric === 'TMAX' ? '#e74c3c' : '#3498db')
            .style('stroke-width', 1.5)
            .style('stroke-dasharray', '5,3')
            .style('opacity', 0.7);
    });

    // TAVG solid line
    lineG.selectAll('.tavg-line')
        .data([sd])
        .join(
            enter => enter.append('path').attr('class', 'tavg-line temp-path'),
            update => update,
            exit => exit.remove()
        )
        .transition().duration(T)
        .attr('d', d3.line()
            .x(d => xScaleLine(d.month))
            .y(d => yScaleLine(d.TAVG))
            .curve(d3.curveMonotoneX))
        .style('fill', 'none')
        .style('stroke', 'steelblue')
        .style('stroke-width', 2.5);

    // Data dots
    lineG.selectAll('.temp-dot')
        .data(sd, d => d.month)
        .join(
            function (enter) {
                return enter.append('circle')
                    .attr('class', 'temp-dot')
                    .attr('r', 5)
                    .style('fill', 'steelblue')
                    .style('stroke', '#fff')
                    .style('stroke-width', 1.5)
                    .on('mouseover', onDotHover)
                    .on('mousemove', onCellMove)
                    .on('mouseout',  onDotOut);
            },
            function (update) { return update; },
            function (exit) { exit.remove(); }
        )
        .raise()
        .transition().duration(T)
        .attr('cx', d => xScaleLine(d.month))
        .attr('cy', d => yScaleLine(d.TAVG));

    // Annotations - warmest / coldest month
    lineG.selectAll('.annotation').remove();

    const warmest = sd.reduce((a, b) => a.TAVG > b.TAVG ? a : b);
    const coldest = sd.reduce((a, b) => a.TAVG < b.TAVG ? a : b);

    lineG.append('text').attr('class', 'annotation')
        .attr('x', xScaleLine(warmest.month))
        .attr('y', yScaleLine(warmest.TAVG) - 14)
        .attr('text-anchor', 'middle')
        .style('font-size', '11px').style('fill', '#e74c3c').style('font-weight', '600')
        .text(`▲ ${warmest.TAVG.toFixed(1)}°F`);

    lineG.append('text').attr('class', 'annotation')
        .attr('x', xScaleLine(coldest.month))
        .attr('y', yScaleLine(coldest.TAVG) + 20)
        .attr('text-anchor', 'middle')
        .style('font-size', '11px').style('fill', '#3498db').style('font-weight', '600')
        .text(`▼ ${coldest.TAVG.toFixed(1)}°F`);

    // Chart title
    lineG.selectAll('.chart-title').remove();
    const name = STATE_NAMES[selectedState] || selectedState;
    lineG.append('text').attr('class', 'chart-title')
        .attr('x', width / 2).attr('y', -22)
        .attr('text-anchor', 'middle')
        .style('font-size', '16px').style('font-weight', '700').style('fill', '#333')
        .text(`${name} - Monthly Temperature Profile`);

    // Inline legend for line types
    lineG.selectAll('.line-legend').remove();
    const items = [
        { label: 'Avg',  color: 'steelblue', dash: '' },
        { label: 'High', color: '#e74c3c',   dash: '5,3' },
        { label: 'Low',  color: '#3498db',   dash: '5,3' }
    ];
    const llg = lineG.append('g').attr('class', 'line-legend')
        .attr('transform', `translate(${width - 150},-15)`);

    items.forEach((it, i) => {
        llg.append('line')
            .attr('x1', i * 55).attr('x2', i * 55 + 18)
            .attr('y1', 0).attr('y2', 0)
            .style('stroke', it.color).style('stroke-width', 2)
            .style('stroke-dasharray', it.dash);
        llg.append('text')
            .attr('x', i * 55 + 22).attr('y', 4)
            .style('font-size', '10px').style('fill', '#666')
            .text(it.label);
    });
}

// =====================================================================
//  EVENT HANDLERS - heatmap
// =====================================================================

function onCellHover(event, d) {
    cellGroup.selectAll('.cell')
        .filter(c => c.state === d.state)
        .style('stroke', '#333').style('stroke-width', '1.5px');

    const name = STATE_NAMES[d.state] || d.state;
    const val  = d[selectedMetric];

    d3.select('#tooltip')
        .style('display', 'block')
        .html(`<strong>${name}</strong> (${d.state})<br/>
               ${MONTHS[d.month - 1]} 2017<br/>
               ${METRIC_LABELS[selectedMetric]}: <strong>${val !== null ? val.toFixed(1) : 'N/A'}</strong>`);
}

function onCellMove(event) {
    d3.select('#tooltip')
        .style('left', (event.pageX + 15) + 'px')
        .style('top',  (event.pageY - 40) + 'px');
}

function onCellOut() {
    cellGroup.selectAll('.cell')
        .style('stroke', 'none');
    d3.select('#tooltip').style('display', 'none');
}

function onCellClick(event, d) {
    selectedState = d.state;

    cellGroup.selectAll('.cell')
        .transition().duration(300)
        .style('opacity', c => c.state === selectedState ? 1 : 0.3);

    updateLineChart();
}

// =====================================================================
//  EVENT HANDLERS - line chart
// =====================================================================

function onDotHover(event, d) {
    d3.select(this)
        .style('stroke', '#333').style('stroke-width', '3px').attr('r', 7);

    d3.select('#tooltip')
        .style('display', 'block')
        .html(`<strong>${STATE_NAMES[d.state] || d.state}</strong><br/>
               ${MONTHS[d.month - 1]} 2017<br/>
               Avg: ${d.TAVG !== null ? d.TAVG.toFixed(1) : '-'}°F<br/>
               High: ${d.TMAX !== null ? d.TMAX.toFixed(1) : '-'}°F<br/>
               Low: ${d.TMIN !== null ? d.TMIN.toFixed(1) : '-'}°F`);
}

function onDotOut() {
    d3.select(this)
        .style('stroke', '#fff').style('stroke-width', '1.5px').attr('r', 5);
    d3.select('#tooltip').style('display', 'none');
}

// =====================================================================
//  EVENT HANDLERS - brush (linking line chart -> heatmap)
// =====================================================================

function onBrush(event) {
    if (!event.selection) {
        cellGroup.selectAll('.cell')
            .transition().duration(300)
            .style('opacity', selectedState
                ? (c => c.state === selectedState ? 1 : 0.3)
                : 1);
        return;
    }

    const [x0, x1] = event.selection;
    const brushed  = d3.range(1, 13).filter(m => {
        const px = xScaleLine(m);
        return px >= x0 && px <= x1;
    });

    cellGroup.selectAll('.cell')
        .transition().duration(200)
        .style('opacity', function (c) {
            const inBrush   = brushed.includes(c.month);
            const isSelected = selectedState ? c.state === selectedState : true;
            if (isSelected && inBrush) return 1;
            if (inBrush) return 0.55;
            return 0.12;
        });
}

// =====================================================================
//  RESET
// =====================================================================

function resetSelection() {
    selectedState = null;

    cellGroup.selectAll('.cell')
        .transition().duration(300)
        .style('opacity', 1);

    lineG.select('.brush').call(brushBehavior.move, null);

    lineG.selectAll('.temp-area, .temp-path, .temp-dot, .annotation, .chart-title, .line-legend')
        .remove();

    lineG.selectAll('.placeholder').remove();
    lineG.append('text').attr('class', 'placeholder')
        .attr('x', width / 2).attr('y', lineH / 2)
        .attr('text-anchor', 'middle')
        .style('fill', '#aaa').style('font-size', '15px')
        .text('Click a state in the heatmap to see its temperature profile');
}
