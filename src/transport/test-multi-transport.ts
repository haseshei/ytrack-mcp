#!/usr/bin/env node

// Simple test script for multi-transport architecture

import { 
  TransportManagerImpl,
  StdioTransport,
  HTTPTransport,
  MCPProtocolHandler,
  TransportConfigBuilder,
  LogLevel
} from "./index.js";

async function testMultiTransport() {
  console.log("Testing Multi-Transport Architecture...\n");
  
  try {
    // Create transport manager and protocol handler
    const transportManager = new TransportManagerImpl();
    const protocolHandler = new MCPProtocolHandler();
    
    // Create test configurations
    const stdioConfig = TransportConfigBuilder.buildStdioConfig({
      logging: { enabled: true, level: LogLevel.DEBUG }
    });
    
    const httpConfig = TransportConfigBuilder.buildHTTPConfig({
      port: 3001, // Use different port for testing
      logging: { enabled: true, level: LogLevel.DEBUG }
    });
    
    // Create transports
    const stdioTransport = new StdioTransport(stdioConfig);
    const httpTransport = new HTTPTransport(httpConfig);
    
    // Set up message handlers
    stdioTransport.onMessage(protocolHandler.handleMessage.bind(protocolHandler));
    httpTransport.onMessage(protocolHandler.handleMessage.bind(protocolHandler));
    
    // Register transports
    transportManager.registerTransport(stdioTransport);
    transportManager.registerTransport(httpTransport);
    
    console.log("✓ Transports registered successfully");
    
    // Test transport manager status
    const status = transportManager.getStatus();
    console.log(`✓ Transport Manager Status: ${status.totalTransports} transports registered`);
    
    // Test configuration validation
    try {
      TransportConfigBuilder.validateConfig(stdioConfig, "stdio");
      TransportConfigBuilder.validateConfig(httpConfig, "http");
      console.log("✓ Configuration validation passed");
    } catch (error) {
      console.error("✗ Configuration validation failed:", error);
      return;
    }
    
    // Test starting HTTP transport only (stdio would interfere with console)
    console.log("\nStarting HTTP transport for testing...");
    await transportManager.startTransport("http");
    
    const activeTransports = transportManager.getActiveTransports();
    console.log(`✓ Active transports: ${activeTransports.join(', ')}`);
    
    // Test transport stats
    const stats = transportManager.getAllStats();
    console.log("✓ Transport stats retrieved:", Object.keys(stats));
    
    // Test stopping transport
    console.log("\nStopping HTTP transport...");
    await transportManager.stopTransport("http");
    
    const finalActiveTransports = transportManager.getActiveTransports();
    console.log(`✓ Active transports after stop: ${finalActiveTransports.length === 0 ? 'none' : finalActiveTransports.join(', ')}`);
    
    console.log("\n✅ Multi-Transport Architecture Test Completed Successfully!");
    
  } catch (error) {
    console.error("\n❌ Multi-Transport Architecture Test Failed:");
    console.error(error);
    process.exit(1);
  }
}

// Run test if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  testMultiTransport().catch((error) => {
    console.error("Test execution failed:", error);
    process.exit(1);
  });
}

export { testMultiTransport };