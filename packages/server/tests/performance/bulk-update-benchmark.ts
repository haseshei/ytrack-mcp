/**
 * Performance Benchmark for Bulk Update Optimization
 * 
 * Compares the performance of the optimized bulk update implementation
 * with various dataset sizes and configurations.
 * 
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
 */

import { bulkUpdateIssues } from '../../src/youtrack/issues.js';
import { BulkUpdateInput } from '../../src/youtrack/types.js';
import { BulkUpdateOptions } from '../../src/performance/bulk-update-orchestrator.js';

/**
 * Performance metrics for a benchmark run
 */
interface BenchmarkMetrics {
  datasetSize: number;
  duration: number;
  throughput: number;
  averageLatency: number;
  successRate: number;
  batchCount: number;
  memoryUsage: {
    heapUsed: number;
    heapTotal: number;
    external: number;
  };
}

/**
 * Benchmark configuration
 */
interface BenchmarkConfig {
  datasetSize: number;
  options?: BulkUpdateOptions;
  description: string;
}

/**
 * Benchmark results comparison
 */
interface BenchmarkComparison {
  config: BenchmarkConfig;
  metrics: BenchmarkMetrics;
}

/**
 * Run a single benchmark test
 */
async function runBenchmark(config: BenchmarkConfig): Promise<BenchmarkMetrics> {
  // Force garbage collection if available
  if (global.gc) {
    global.gc();
  }

  // Capture initial memory
  const memBefore = process.memoryUsage();

  // Create test data
  const input: BulkUpdateInput = {
    issueIds: Array.from({ length: config.datasetSize }, (_, i) => `BENCH-${i + 1}`),
    fields: { State: 'In Progress', Priority: 'Normal' }
  };

  // Run the bulk update
  const startTime = Date.now();
  const result = await bulkUpdateIssues(input, config.options);
  const endTime = Date.now();

  // Capture final memory
  const memAfter = process.memoryUsage();

  // Calculate metrics
  const duration = endTime - startTime;
  const throughput = (config.datasetSize / duration) * 1000; // issues per second
  const averageLatency = duration / config.datasetSize; // ms per issue
  const successRate = (result.summary.succeeded / result.summary.total) * 100;

  return {
    datasetSize: config.datasetSize,
    duration,
    throughput,
    averageLatency,
    successRate,
    batchCount: result.summary.batchCount || 1,
    memoryUsage: {
      heapUsed: memAfter.heapUsed - memBefore.heapUsed,
      heapTotal: memAfter.heapTotal - memBefore.heapTotal,
      external: memAfter.external - memBefore.external,
    }
  };
}

/**
 * Format bytes to human-readable string
 */
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(Math.abs(bytes)) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

/**
 * Format duration to human-readable string
 */
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms.toFixed(0)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

/**
 * Print benchmark results
 */
function printResults(comparisons: BenchmarkComparison[]): void {
  console.log('\n' + '='.repeat(80));
  console.log('BULK UPDATE PERFORMANCE BENCHMARK RESULTS');
  console.log('='.repeat(80) + '\n');

  for (const comparison of comparisons) {
    const { config, metrics } = comparison;
    
    console.log(`\n${config.description}`);
    console.log('-'.repeat(80));
    console.log(`Dataset Size:      ${metrics.datasetSize} issues`);
    console.log(`Duration:          ${formatDuration(metrics.duration)}`);
    console.log(`Throughput:        ${metrics.throughput.toFixed(2)} issues/second`);
    console.log(`Avg Latency:       ${metrics.averageLatency.toFixed(2)}ms per issue`);
    console.log(`Success Rate:      ${metrics.successRate.toFixed(1)}%`);
    console.log(`Batch Count:       ${metrics.batchCount} batches`);
    console.log(`Memory (Heap):     ${formatBytes(metrics.memoryUsage.heapUsed)}`);
    console.log(`Memory (Total):    ${formatBytes(metrics.memoryUsage.heapTotal)}`);
  }

  console.log('\n' + '='.repeat(80));
  console.log('PERFORMANCE COMPARISON');
  console.log('='.repeat(80) + '\n');

  // Group by dataset size for comparison
  const bySize = new Map<number, BenchmarkComparison[]>();
  for (const comparison of comparisons) {
    const size = comparison.config.datasetSize;
    if (!bySize.has(size)) {
      bySize.set(size, []);
    }
    bySize.get(size)!.push(comparison);
  }

  // Compare configurations for each dataset size
  for (const [size, configs] of bySize.entries()) {
    if (configs.length > 1) {
      console.log(`\nDataset Size: ${size} issues`);
      console.log('-'.repeat(80));
      
      const baseline = configs[0];
      for (let i = 1; i < configs.length; i++) {
        const current = configs[i];
        const speedup = baseline.metrics.duration / current.metrics.duration;
        const throughputImprovement = ((current.metrics.throughput - baseline.metrics.throughput) / baseline.metrics.throughput) * 100;
        
        console.log(`\n${current.config.description} vs ${baseline.config.description}:`);
        console.log(`  Speedup:              ${speedup.toFixed(2)}x`);
        console.log(`  Throughput Gain:      ${throughputImprovement > 0 ? '+' : ''}${throughputImprovement.toFixed(1)}%`);
        console.log(`  Duration Reduction:   ${formatDuration(baseline.metrics.duration - current.metrics.duration)}`);
      }
    }
  }

  console.log('\n' + '='.repeat(80) + '\n');
}

/**
 * Generate performance report
 */
function generateReport(comparisons: BenchmarkComparison[]): string {
  let report = '# Bulk Update Performance Benchmark Report\n\n';
  report += `Generated: ${new Date().toISOString()}\n\n`;
  
  report += '## Summary\n\n';
  report += 'This benchmark compares the performance of the optimized bulk update implementation ';
  report += 'across various dataset sizes and configurations.\n\n';
  
  report += '## Results\n\n';
  
  for (const comparison of comparisons) {
    const { config, metrics } = comparison;
    
    report += `### ${config.description}\n\n`;
    report += '| Metric | Value |\n';
    report += '|--------|-------|\n';
    report += `| Dataset Size | ${metrics.datasetSize} issues |\n`;
    report += `| Duration | ${formatDuration(metrics.duration)} |\n`;
    report += `| Throughput | ${metrics.throughput.toFixed(2)} issues/sec |\n`;
    report += `| Avg Latency | ${metrics.averageLatency.toFixed(2)}ms/issue |\n`;
    report += `| Success Rate | ${metrics.successRate.toFixed(1)}% |\n`;
    report += `| Batch Count | ${metrics.batchCount} |\n`;
    report += `| Memory (Heap) | ${formatBytes(metrics.memoryUsage.heapUsed)} |\n`;
    report += '\n';
  }
  
  report += '## Performance Comparison\n\n';
  
  // Group by dataset size
  const bySize = new Map<number, BenchmarkComparison[]>();
  for (const comparison of comparisons) {
    const size = comparison.config.datasetSize;
    if (!bySize.has(size)) {
      bySize.set(size, []);
    }
    bySize.get(size)!.push(comparison);
  }
  
  for (const [size, configs] of bySize.entries()) {
    if (configs.length > 1) {
      report += `### Dataset Size: ${size} issues\n\n`;
      
      const baseline = configs[0];
      for (let i = 1; i < configs.length; i++) {
        const current = configs[i];
        const speedup = baseline.metrics.duration / current.metrics.duration;
        const throughputImprovement = ((current.metrics.throughput - baseline.metrics.throughput) / baseline.metrics.throughput) * 100;
        
        report += `**${current.config.description}** vs **${baseline.config.description}**:\n\n`;
        report += `- Speedup: ${speedup.toFixed(2)}x\n`;
        report += `- Throughput Gain: ${throughputImprovement > 0 ? '+' : ''}${throughputImprovement.toFixed(1)}%\n`;
        report += `- Duration Reduction: ${formatDuration(baseline.metrics.duration - current.metrics.duration)}\n\n`;
      }
    }
  }
  
  report += '## Recommendations\n\n';
  report += '### Configuration Guidelines\n\n';
  report += '- **Small batches (< 50 issues)**: Use default settings for optimal balance\n';
  report += '- **Medium batches (50-200 issues)**: Consider compact response format for better performance\n';
  report += '- **Large batches (200+ issues)**: Use compact format with adjusted batch size (25-50)\n';
  report += '- **Very large batches (500+ issues)**: Use compact format, smaller batches (25), and monitor memory\n\n';
  report += '### Performance Tuning\n\n';
  report += '1. **Response Format**: Use `compact` format for 50-80% response size reduction\n';
  report += '2. **Batch Size**: Adjust based on issue complexity and network latency\n';
  report += '3. **Concurrency**: Increase for better throughput, but monitor server load\n';
  report += '4. **Caching**: Enable metadata caching for repeated operations on same projects\n\n';
  
  return report;
}

/**
 * Setup mock environment for benchmarking
 */
function setupBenchmarkEnvironment() {
  // Set required environment variables
  process.env.YT_BASE = process.env.YT_BASE || 'https://track.sheikh.cloud';
  process.env.YT_TOKEN = process.env.YT_TOKEN || 'perm-aGFzZWVi.NDQtMA==.0wWCs4TNVUfvQRzKd8sG1dPla6KKdq';
}

/**
 * Main benchmark execution
 */
async function main() {
  console.log('Setting up benchmark environment...');
  setupBenchmarkEnvironment();

  const benchmarkConfigs: BenchmarkConfig[] = [
    // Small dataset - default settings
    {
      datasetSize: 10,
      description: '10 issues - Default Settings'
    },
    {
      datasetSize: 10,
      options: { responseFormat: 'compact' },
      description: '10 issues - Compact Format'
    },
    
    // Medium dataset - default settings
    {
      datasetSize: 50,
      description: '50 issues - Default Settings'
    },
    {
      datasetSize: 50,
      options: { responseFormat: 'compact' },
      description: '50 issues - Compact Format'
    },
    {
      datasetSize: 50,
      options: { responseFormat: 'compact', batchSize: 25 },
      description: '50 issues - Compact Format, Batch Size 25'
    },
    
    // Large dataset - default settings
    {
      datasetSize: 100,
      description: '100 issues - Default Settings'
    },
    {
      datasetSize: 100,
      options: { responseFormat: 'compact' },
      description: '100 issues - Compact Format'
    },
    {
      datasetSize: 100,
      options: { responseFormat: 'compact', batchSize: 25, concurrency: 15 },
      description: '100 issues - Optimized (Compact, Batch 25, Concurrency 15)'
    },
    
    // Very large dataset - optimized settings
    {
      datasetSize: 500,
      description: '500 issues - Default Settings'
    },
    {
      datasetSize: 500,
      options: { responseFormat: 'compact', batchSize: 50 },
      description: '500 issues - Compact Format, Batch Size 50'
    },
    {
      datasetSize: 500,
      options: { responseFormat: 'compact', batchSize: 25, concurrency: 20 },
      description: '500 issues - Highly Optimized (Compact, Batch 25, Concurrency 20)'
    }
  ];

  const comparisons: BenchmarkComparison[] = [];

  console.log('\nRunning benchmarks...\n');

  for (const config of benchmarkConfigs) {
    console.log(`Running: ${config.description}...`);
    try {
      const metrics = await runBenchmark(config);
      comparisons.push({ config, metrics });
      console.log(`  ✓ Completed in ${formatDuration(metrics.duration)}`);
    } catch (error) {
      console.error(`  ✗ Failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Print results to console
  printResults(comparisons);

  // Generate markdown report
  const report = generateReport(comparisons);
  console.log('\n' + '='.repeat(80));
  console.log('MARKDOWN REPORT');
  console.log('='.repeat(80) + '\n');
  console.log(report);

  console.log('\nBenchmark complete!');
}

// Run benchmark if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error('Benchmark failed:', error);
    process.exit(1);
  });
}

export { runBenchmark, printResults, generateReport, BenchmarkMetrics, BenchmarkConfig, BenchmarkComparison };
