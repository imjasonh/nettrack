// Initialize database connection
const dbPromise = (async () => {
  const dbInstance = new NetTrackDB();
  await dbInstance.init();
  return dbInstance;
})();

// Load and display stats
async function loadStats() {
  try {
    const db = await dbPromise;
    const count = await db.getCount();
    const requests = await db.getAllRequests();

    document.getElementById("record-count").textContent =
      `${count} requests tracked`;

    // Find oldest timestamp
    if (requests.length > 0) {
      const oldestTimestamp = Math.min(
        ...requests.map((r) => r.request_started),
      );
      const oldestDate = new Date(oldestTimestamp);
      const formattedDate = oldestDate.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      document.getElementById("data-since").textContent =
        `Data recorded since ${formattedDate}`;
    } else {
      document.getElementById("data-since").textContent = "";
    }
  } catch (e) {
    document.getElementById("record-count").textContent = "Error loading stats";
    console.error("Error loading stats:", e);
  }
}

// Export data as CSV
async function exportCSV() {
  try {
    const exportBtn = document.getElementById("export-btn");
    exportBtn.disabled = true;
    exportBtn.textContent = "Exporting...";

    const db = await dbPromise;
    const requests = await db.getAllRequests();

    if (requests.length === 0) {
      alert("No data to export");
      exportBtn.disabled = false;
      exportBtn.textContent = "Export CSV";
      return;
    }

    // Build CSV
    const headers = [
      "request_started",
      "browser_host",
      "resource_host",
      "milliseconds",
      "resource_type",
    ];
    let csv = headers.join(",") + "\n";

    for (const record of requests) {
      const row = [
        record.request_started,
        escapeCSV(record.browser_host),
        escapeCSV(record.resource_host),
        record.milliseconds,
        escapeCSV(record.resource_type),
      ];
      csv += row.join(",") + "\n";
    }

    // Download CSV
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nettrack-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    exportBtn.disabled = false;
    exportBtn.textContent = "Export CSV";
  } catch (e) {
    alert("Error exporting CSV: " + e.message);
    console.error("Error exporting CSV:", e);
    exportBtn.disabled = false;
    exportBtn.textContent = "Export CSV";
  }
}

// Escape CSV fields that contain commas, quotes, or newlines
function escapeCSV(field) {
  if (field == null) return "";
  const str = String(field);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

// Aggregate percentage data for bar chart
function aggregatePercentageData(requests) {
  const byHost = {};
  const timeOnPage = {};

  for (const req of requests) {
    const host = req.browser_host || "unknown";

    if (req.resource_type === "page_visit") {
      timeOnPage[host] = (timeOnPage[host] || 0) + req.milliseconds;
    } else {
      byHost[host] = (byHost[host] || 0) + req.milliseconds;
    }
  }

  // Only include hosts where we have both waiting time and page time
  return Object.entries(byHost)
    .filter(([host, waitMs]) => timeOnPage[host] && timeOnPage[host] > 0)
    .map(([host, waitMs]) => ({
      host: host,
      waitMs: waitMs,
      totalMs: timeOnPage[host],
      percentage: ((waitMs / timeOnPage[host]) * 100).toFixed(2),
    }))
    .sort((a, b) => b.percentage - a.percentage)
    .slice(0, 10); // Top 10 by percentage
}

// Aggregate time by browser host with percentage calculation
function aggregateByBrowserHost(requests) {
  const byHost = {};
  const timeOnPage = {};

  for (const req of requests) {
    const host = req.browser_host || "unknown";

    if (req.resource_type === "page_visit") {
      // This is time spent on the page
      timeOnPage[host] = (timeOnPage[host] || 0) + req.milliseconds;
    } else {
      // This is waiting time
      byHost[host] = (byHost[host] || 0) + req.milliseconds;
    }
  }

  return Object.entries(byHost)
    .map(([host, waitMs]) => ({
      label: host,
      value: waitMs,
      totalTime: timeOnPage[host] || 0,
      percentage: timeOnPage[host]
        ? ((waitMs / timeOnPage[host]) * 100).toFixed(2)
        : 0,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10); // Top 10
}

// Aggregate time by day and browser host
function aggregateByDayAndHost(requests) {
  const byDayHost = {};

  for (const req of requests) {
    // Skip page_visit records for this chart (only waiting time)
    if (req.resource_type === "page_visit") continue;

    const date = new Date(req.request_started);
    const day = date.toISOString().split("T")[0]; // YYYY-MM-DD
    const host = req.browser_host || "unknown";

    if (!byDayHost[day]) {
      byDayHost[day] = {};
    }
    byDayHost[day][host] = (byDayHost[day][host] || 0) + req.milliseconds;
  }

  // Convert to array format for stacked bar chart
  const days = Object.keys(byDayHost).sort();
  const hosts = new Set();

  // Get all unique hosts
  for (const day of days) {
    for (const host of Object.keys(byDayHost[day])) {
      hosts.add(host);
    }
  }

  // Limit to top hosts
  const hostTotals = {};
  for (const host of hosts) {
    hostTotals[host] = 0;
    for (const day of days) {
      hostTotals[host] += byDayHost[day][host] || 0;
    }
  }

  const topHosts = Object.entries(hostTotals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([host]) => host);

  return {
    days: days.slice(-14), // Last 14 days
    hosts: topHosts,
    data: days.slice(-14).map((day) => {
      const values = { day };
      for (const host of topHosts) {
        values[host] = byDayHost[day]?.[host] || 0;
      }
      return values;
    }),
  };
}

// Aggregate time by resource type
function aggregateByResourceType(requests) {
  const byType = {};

  for (const req of requests) {
    // Skip page_visit records for this chart
    if (req.resource_type === "page_visit") continue;

    const type = req.resource_type || "unknown";
    byType[type] = (byType[type] || 0) + req.milliseconds;
  }

  return Object.entries(byType)
    .map(([type, ms]) => ({ label: type, value: ms }))
    .sort((a, b) => b.value - a.value);
}

// Aggregate time by resource host
function aggregateByResourceHost(requests) {
  const byHost = {};

  for (const req of requests) {
    // Skip page_visit records for this chart
    if (req.resource_type === "page_visit") continue;

    const host = req.resource_host || "unknown";
    byHost[host] = (byHost[host] || 0) + req.milliseconds;
  }

  return Object.entries(byHost)
    .map(([host, ms]) => ({ label: host, value: ms }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10); // Top 10
}

// Format milliseconds to human-readable string
function formatTime(ms) {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3600000) return `${(ms / 60000).toFixed(1)}m`;
  return `${(ms / 3600000).toFixed(1)}h`;
}

// Draw pie chart
function drawPieChart(containerId, data, title) {
  const container = document.getElementById(containerId);
  container.innerHTML = ""; // Clear previous chart

  if (!data || data.length === 0) {
    container.innerHTML =
      '<p style="text-align: center; color: #999;">No data available</p>';
    return;
  }

  const width = 460;
  const height = 280;
  const radius = Math.min(width, height) / 2 - 50;

  const svg = d3
    .select(`#${containerId}`)
    .append("svg")
    .attr("width", width)
    .attr("height", height)
    .append("g")
    .attr("transform", `translate(${width / 2},${height / 2})`);

  const color = d3.scaleOrdinal(d3.schemeCategory10);

  const pie = d3
    .pie()
    .value((d) => d.value)
    .sort(null);

  const arc = d3.arc().innerRadius(0).outerRadius(radius);

  const arcs = svg.selectAll("arc").data(pie(data)).enter().append("g");

  arcs
    .append("path")
    .attr("d", arc)
    .attr("fill", (d, i) => color(i))
    .attr("stroke", "white")
    .style("stroke-width", "2px")
    .append("title")
    .text((d) => {
      let tooltip = `${d.data.label}: ${formatTime(d.data.value)}`;
      if (d.data.percentage !== undefined && d.data.totalTime) {
        tooltip += `\nTime on page: ${formatTime(d.data.totalTime)}\nWaiting: ${d.data.percentage}%`;
      }
      return tooltip;
    });

  // Add legend
  const legend = svg
    .selectAll(".legend")
    .data(data)
    .enter()
    .append("g")
    .attr("class", "legend")
    .attr(
      "transform",
      (d, i) => `translate(${radius + 20},${i * 20 - data.length * 10})`,
    );

  legend
    .append("rect")
    .attr("width", 12)
    .attr("height", 12)
    .attr("fill", (d, i) => color(i));

  legend
    .append("text")
    .attr("x", 18)
    .attr("y", 10)
    .style("font-size", "9px")
    .text((d) => {
      const label =
        d.label.length > 12 ? d.label.substring(0, 12) + "..." : d.label;
      if (d.percentage !== undefined && d.totalTime) {
        return `${label} (${d.percentage}%)`;
      }
      return `${label} (${formatTime(d.value)})`;
    });
}

// Draw stacked bar chart
function drawStackedBarChart(containerId, aggregatedData) {
  const container = document.getElementById(containerId);
  container.innerHTML = ""; // Clear previous chart

  if (
    !aggregatedData ||
    !aggregatedData.data ||
    aggregatedData.data.length === 0
  ) {
    container.innerHTML =
      '<p style="text-align: center; color: #999;">No data available</p>';
    return;
  }

  const { days, hosts, data } = aggregatedData;

  const margin = { top: 10, right: 80, bottom: 60, left: 50 };
  const width = 460 - margin.left - margin.right;
  const height = 250 - margin.top - margin.bottom;

  const svg = d3
    .select(`#${containerId}`)
    .append("svg")
    .attr("width", width + margin.left + margin.right)
    .attr("height", height + margin.top + margin.bottom)
    .append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

  // Scales
  const x = d3
    .scaleBand()
    .domain(data.map((d) => d.day))
    .range([0, width])
    .padding(0.2);

  const y = d3
    .scaleLinear()
    .domain([
      0,
      d3.max(data, (d) => hosts.reduce((sum, host) => sum + (d[host] || 0), 0)),
    ])
    .nice()
    .range([height, 0]);

  const color = d3.scaleOrdinal(d3.schemeCategory10);

  // Stack the data
  const stack = d3.stack().keys(hosts);

  const series = stack(data);

  // Draw bars
  svg
    .selectAll(".series")
    .data(series)
    .enter()
    .append("g")
    .attr("class", "series")
    .attr("fill", (d) => color(d.key))
    .selectAll("rect")
    .data((d) => d)
    .enter()
    .append("rect")
    .attr("x", (d) => x(d.data.day))
    .attr("y", (d) => y(d[1]))
    .attr("height", (d) => y(d[0]) - y(d[1]))
    .attr("width", x.bandwidth())
    .append("title")
    .text(function (d) {
      const host = d3.select(this.parentNode.parentNode).datum().key;
      const value = d.data[host];
      return `${host}: ${formatTime(value)}`;
    });

  // Add axes
  svg
    .append("g")
    .attr("transform", `translate(0,${height})`)
    .call(d3.axisBottom(x))
    .selectAll("text")
    .style("font-size", "10px")
    .attr("transform", "rotate(-45)")
    .style("text-anchor", "end");

  svg
    .append("g")
    .call(d3.axisLeft(y).tickFormat((d) => formatTime(d)))
    .style("font-size", "10px");

  // Add legend
  const legend = svg
    .selectAll(".legend")
    .data(hosts)
    .enter()
    .append("g")
    .attr("class", "legend")
    .attr("transform", (d, i) => `translate(${width + 10},${i * 20})`);

  legend
    .append("rect")
    .attr("width", 12)
    .attr("height", 12)
    .attr("fill", (d) => color(d));

  legend
    .append("text")
    .attr("x", 18)
    .attr("y", 10)
    .style("font-size", "11px")
    .text((d) => (d.length > 15 ? d.substring(0, 15) + "..." : d));
}

// Draw horizontal bar chart for percentages
function drawPercentageBarChart(containerId, data) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";

  if (!data || data.length === 0) {
    container.innerHTML =
      '<p style="text-align: center; color: #999;">No data available</p>';
    return;
  }

  const margin = { top: 20, right: 40, bottom: 40, left: 120 };
  const width = 460 - margin.left - margin.right;
  const height = Math.max(200, data.length * 35) - margin.top - margin.bottom;

  const svg = d3
    .select(`#${containerId}`)
    .append("svg")
    .attr("width", width + margin.left + margin.right)
    .attr("height", height + margin.top + margin.bottom)
    .append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

  // Scales
  const x = d3
    .scaleLinear()
    .domain([
      0,
      Math.max(
        5,
        d3.max(data, (d) => parseFloat(d.percentage)),
      ),
    ])
    .nice()
    .range([0, width]);

  const y = d3
    .scaleBand()
    .domain(data.map((d) => d.host))
    .range([0, height])
    .padding(0.2);

  // Draw bars
  svg
    .selectAll(".bar")
    .data(data)
    .enter()
    .append("rect")
    .attr("class", "bar")
    .attr("x", 0)
    .attr("y", (d) => y(d.host))
    .attr("width", (d) => x(parseFloat(d.percentage)))
    .attr("height", y.bandwidth())
    .attr("fill", "#4285f4")
    .append("title")
    .text(
      (d) =>
        `${d.host}\nWaiting: ${formatTime(d.waitMs)} (${d.percentage}%)\nActive time: ${formatTime(d.totalMs)}`,
    );

  // Add percentage labels on bars
  svg
    .selectAll(".label")
    .data(data)
    .enter()
    .append("text")
    .attr("class", "label")
    .attr("x", (d) => x(parseFloat(d.percentage)) + 5)
    .attr("y", (d) => y(d.host) + y.bandwidth() / 2)
    .attr("dy", "0.35em")
    .style("font-size", "11px")
    .style("fill", "#333")
    .text((d) => `${d.percentage}%`);

  // Add axes
  svg
    .append("g")
    .attr("transform", `translate(0,${height})`)
    .call(
      d3
        .axisBottom(x)
        .ticks(5)
        .tickFormat((d) => `${d}%`),
    )
    .style("font-size", "10px");

  svg
    .append("g")
    .call(
      d3
        .axisLeft(y)
        .tickFormat((d) => (d.length > 20 ? d.substring(0, 20) + "..." : d)),
    )
    .style("font-size", "11px");
}

// Load and render all charts
async function loadCharts() {
  try {
    const db = await dbPromise;
    const requests = await db.getAllRequests();

    // Always render charts (they'll show "No data available" if empty)
    const percentageData = aggregatePercentageData(requests);
    drawPercentageBarChart("percentage-chart", percentageData);

    const browserHostData = aggregateByBrowserHost(requests);
    drawPieChart("browser-host-chart", browserHostData, "Browser Host");

    const dailyData = aggregateByDayAndHost(requests);
    drawStackedBarChart("daily-chart", dailyData);
  } catch (e) {
    console.error("Error loading charts:", e);
  }
}

// Clear all data
async function clearData() {
  console.log("clearData function called");

  try {
    const clearBtn = document.getElementById("clear-btn");
    clearBtn.disabled = true;
    clearBtn.textContent = "Clearing...";

    const db = await dbPromise;
    console.log("Clearing data...");
    await db.clearAllData();
    console.log("Data cleared successfully");

    // Verify count
    const count = await db.getCount();
    console.log("Count after clear:", count);

    // Reload stats and charts
    await loadStats();
    await loadCharts();

    clearBtn.disabled = false;
    clearBtn.textContent = "Clear All Data";

    alert("Data cleared successfully!");
  } catch (e) {
    alert("Error clearing data: " + e.message);
    console.error("Error clearing data:", e);
    clearBtn.disabled = false;
    clearBtn.textContent = "Clear All Data";
  }
}

// Initialize
document.addEventListener("DOMContentLoaded", () => {
  console.log("Popup initialized");
  loadStats();
  loadCharts();

  const exportBtn = document.getElementById("export-btn");
  const clearBtn = document.getElementById("clear-btn");

  console.log("Export button:", exportBtn);
  console.log("Clear button:", clearBtn);

  if (exportBtn) {
    exportBtn.addEventListener("click", exportCSV);
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      console.log("Clear button clicked!");
      clearData();
    });
  } else {
    console.error("Clear button not found!");
  }
});
