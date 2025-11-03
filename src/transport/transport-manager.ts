// Transport Manager implementation for handling multiple transport protocols

import { 
  TransportManager as ITransportManager,
  Transport,
  TransportConfig,
  TransportStats,
  TransportError,
  TransportErrorType,
  LogLevel
} from "./interfaces.js";

// Event emitter for transport events
interface TransportEventHandler {
  (transportName: string, data?: any): void;
}

// Transport Manager implementation
export class TransportManager implements ITransportManager {
  private transports: Map<string, Transport> = new Map();
  private eventHandlers: Map<string, TransportEventHandler[]> = new Map();
  private startupOrder: string[] = [];
  
  constructor() {
    this.log(LogLevel.INFO, "Transport Manager initialized");
  }
  
  // Transport registration
  public registerTransport(transport: Transport): void {
    if (this.transports.has(transport.name)) {
      throw new TransportError(
        `Transport with name '${transport.name}' is already registered`,
        TransportErrorType.CONFIGURATION_ERROR,
        transport.name
      );
    }
    
    this.transports.set(transport.name, transport);
    this.startupOrder.push(transport.name);
    
    this.log(LogLevel.INFO, `Registered transport: ${transport.name} (${transport.type})`);
    this.emitEvent('transport:registered', transport.name, { type: transport.type });
  }
  
  public unregisterTransport(name: string): void {
    const transport = this.transports.get(name);
    if (!transport) {
      throw new TransportError(
        `Transport '${name}' not found`,
        TransportErrorType.TRANSPORT_NOT_FOUND,
        name
      );
    }
    
    // Stop transport if running
    if (transport.isRunning()) {
      this.log(LogLevel.WARN, `Stopping running transport before unregistering: ${name}`);
      transport.stop().catch(error => {
        this.log(LogLevel.ERROR, `Error stopping transport ${name}: ${error.message}`);
      });
    }
    
    this.transports.delete(name);
    this.startupOrder = this.startupOrder.filter(n => n !== name);
    
    this.log(LogLevel.INFO, `Unregistered transport: ${name}`);
    this.emitEvent('transport:unregistered', name);
  }
  
  public getTransport(name: string): Transport | undefined {
    return this.transports.get(name);
  }
  
  public getAllTransports(): Transport[] {
    return Array.from(this.transports.values());
  }
  
  // Lifecycle management
  public async startAll(): Promise<void> {
    this.log(LogLevel.INFO, `Starting all transports in order: ${this.startupOrder.join(', ')}`);
    
    const results: Array<{ name: string; success: boolean; error?: Error }> = [];
    
    // Start transports in registration order
    for (const name of this.startupOrder) {
      try {
        await this.startTransport(name);
        results.push({ name, success: true });
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        results.push({ name, success: false, error: err });
        this.log(LogLevel.ERROR, `Failed to start transport ${name}: ${err.message}`);
      }
    }
    
    const successful = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);
    
    this.log(LogLevel.INFO, `Transport startup complete: ${successful.length} successful, ${failed.length} failed`);
    
    if (failed.length > 0) {
      const failedNames = failed.map(f => f.name).join(', ');
      this.log(LogLevel.WARN, `Failed to start transports: ${failedNames}`);
    }
    
    this.emitEvent('transports:started', 'all', { successful: successful.length, failed: failed.length });
  }
  
  public async stopAll(): Promise<void> {
    this.log(LogLevel.INFO, "Stopping all transports");
    
    const runningTransports = Array.from(this.transports.values()).filter(t => t.isRunning());
    const results: Array<{ name: string; success: boolean; error?: Error }> = [];
    
    // Stop all transports concurrently
    await Promise.allSettled(
      runningTransports.map(async (transport) => {
        try {
          await transport.stop();
          results.push({ name: transport.name, success: true });
          this.log(LogLevel.INFO, `Stopped transport: ${transport.name}`);
        } catch (error) {
          const err = error instanceof Error ? error : new Error(String(error));
          results.push({ name: transport.name, success: false, error: err });
          this.log(LogLevel.ERROR, `Failed to stop transport ${transport.name}: ${err.message}`);
        }
      })
    );
    
    const successful = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);
    
    this.log(LogLevel.INFO, `Transport shutdown complete: ${successful.length} successful, ${failed.length} failed`);
    
    this.emitEvent('transports:stopped', 'all', { successful: successful.length, failed: failed.length });
  }
  
  public async startTransport(name: string): Promise<void> {
    const transport = this.transports.get(name);
    if (!transport) {
      throw new TransportError(
        `Transport '${name}' not found`,
        TransportErrorType.TRANSPORT_NOT_FOUND,
        name
      );
    }
    
    if (transport.isRunning()) {
      this.log(LogLevel.WARN, `Transport ${name} is already running`);
      return;
    }
    
    try {
      await transport.start();
      this.log(LogLevel.INFO, `Started transport: ${name}`);
      this.emitEvent('transport:started', name);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.log(LogLevel.ERROR, `Failed to start transport ${name}: ${message}`);
      this.emitEvent('transport:start-failed', name, { error: message });
      throw error;
    }
  }
  
  public async stopTransport(name: string): Promise<void> {
    const transport = this.transports.get(name);
    if (!transport) {
      throw new TransportError(
        `Transport '${name}' not found`,
        TransportErrorType.TRANSPORT_NOT_FOUND,
        name
      );
    }
    
    if (!transport.isRunning()) {
      this.log(LogLevel.WARN, `Transport ${name} is not running`);
      return;
    }
    
    try {
      await transport.stop();
      this.log(LogLevel.INFO, `Stopped transport: ${name}`);
      this.emitEvent('transport:stopped', name);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.log(LogLevel.ERROR, `Failed to stop transport ${name}: ${message}`);
      this.emitEvent('transport:stop-failed', name, { error: message });
      throw error;
    }
  }
  
  // Status and monitoring
  public getActiveTransports(): string[] {
    return Array.from(this.transports.values())
      .filter(transport => transport.isRunning())
      .map(transport => transport.name);
  }
  
  public getTransportStats(name: string): TransportStats | undefined {
    const transport = this.transports.get(name);
    if (!transport) {
      return undefined;
    }
    
    // Get stats from transport if it has getStats method
    if ('getStats' in transport && typeof transport.getStats === 'function') {
      return (transport as any).getStats();
    }
    
    // Return basic stats if transport doesn't provide detailed stats
    return {
      connectionsTotal: 0,
      connectionsActive: transport.isRunning() ? 1 : 0,
      messagesReceived: 0,
      messagesSent: 0,
      errorsTotal: 0,
      uptime: 0
    };
  }
  
  public getAllStats(): Record<string, TransportStats> {
    const stats: Record<string, TransportStats> = {};
    
    for (const [name, transport] of this.transports) {
      const transportStats = this.getTransportStats(name);
      if (transportStats) {
        stats[name] = transportStats;
      }
    }
    
    return stats;
  }
  
  // Configuration
  public updateTransportConfig(name: string, config: Partial<TransportConfig>): void {
    const transport = this.transports.get(name);
    if (!transport) {
      throw new TransportError(
        `Transport '${name}' not found`,
        TransportErrorType.TRANSPORT_NOT_FOUND,
        name
      );
    }
    
    transport.updateConfig(config);
    this.log(LogLevel.INFO, `Updated configuration for transport: ${name}`);
    this.emitEvent('transport:config-updated', name, config);
  }
  
  // Event handling
  public onTransportEvent(event: string, handler: TransportEventHandler): void {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, []);
    }
    
    this.eventHandlers.get(event)!.push(handler);
    this.log(LogLevel.DEBUG, `Registered event handler for: ${event}`);
  }
  
  private emitEvent(event: string, transportName: string, data?: any): void {
    const handlers = this.eventHandlers.get(event);
    if (!handlers || handlers.length === 0) {
      return;
    }
    
    for (const handler of handlers) {
      try {
        handler(transportName, data);
      } catch (error) {
        this.log(LogLevel.ERROR, `Error in event handler for ${event}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  
  // Utility methods
  public getStatus(): {
    totalTransports: number;
    activeTransports: number;
    transportDetails: Array<{
      name: string;
      type: string;
      running: boolean;
      stats?: TransportStats;
    }>;
  } {
    const transportDetails = Array.from(this.transports.values()).map(transport => ({
      name: transport.name,
      type: transport.type,
      running: transport.isRunning(),
      stats: this.getTransportStats(transport.name)
    }));
    
    return {
      totalTransports: this.transports.size,
      activeTransports: this.getActiveTransports().length,
      transportDetails
    };
  }
  
  public async restart(name?: string): Promise<void> {
    if (name) {
      // Restart specific transport
      this.log(LogLevel.INFO, `Restarting transport: ${name}`);
      await this.stopTransport(name);
      await this.startTransport(name);
    } else {
      // Restart all transports
      this.log(LogLevel.INFO, "Restarting all transports");
      await this.stopAll();
      await this.startAll();
    }
  }
  
  public async gracefulShutdown(timeoutMs: number = 10000): Promise<void> {
    this.log(LogLevel.INFO, `Starting graceful shutdown with ${timeoutMs}ms timeout`);
    
    const shutdownPromise = this.stopAll();
    const timeoutPromise = new Promise<void>((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Graceful shutdown timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });
    
    try {
      await Promise.race([shutdownPromise, timeoutPromise]);
      this.log(LogLevel.INFO, "Graceful shutdown completed");
    } catch (error) {
      this.log(LogLevel.ERROR, `Graceful shutdown failed: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  }
  
  private log(level: LogLevel, message: string, metadata?: Record<string, any>): void {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level,
      component: 'TransportManager',
      message,
      ...metadata
    };
    
    // Use console.error for server-side logging (doesn't interfere with stdio)
    console.error(`[${timestamp}] [${level.toUpperCase()}] [TransportManager] ${message}`, 
      metadata ? JSON.stringify(metadata) : '');
  }
}