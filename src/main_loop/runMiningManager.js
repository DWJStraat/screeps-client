function runMiningManager(room) {
    const manager = miningManager && miningManager
        ? miningManager
        : miningManager;

    try {
        if (typeof manager === 'function') {
            manager(room);
        } else if (manager && typeof manager.run === 'function') {
            manager.run(room);
        } else if (!Memory.miningManagerExportErrorLogged) {
            console.error('[Mining Manager] Module export does not provide a run function');
            Memory.miningManagerExportErrorLogged = true;
        }
    } catch (err) {
        console.error('[Mining Manager Error]:', err.stack || err.message);
    }
}
module.exports=runMiningManager