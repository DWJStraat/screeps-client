const RoomCache = {
    _tick: -1,
    _data: {},

    reset() {
        if (this._tick !== Game.time) {
            this._tick = Game.time;
            this._data = {};
        }
    },

    get(room, findConstant) {
        this.reset();
        const key = `${room.name}_${findConstant}`;
        if (!this._data[key]) {
            this._data[key] = room.find(findConstant);
        }
        return this._data[key];
    }
};

module.exports = RoomCache;
