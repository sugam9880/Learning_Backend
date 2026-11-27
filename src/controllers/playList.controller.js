import { ApiError } from "../utils/Apierrors.js";
import { apiResponse } from "../utils/Apiresponse.js";
import mongoose from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Playlist } from "../models/playList.model.js";
import { Video } from "../models/video.model.js";

const createPlayList = asyncHandler(async (req, res) => {
  const { name, description } = req.body;
  const { videoId } = req.params; // id
  const owner = req.user?._id;

  if (!(name && description)) {
    throw new ApiError(409, "server failed try again");
  }
  const PlayListData = {
    name,
    description,
    owner,
  };
  if (videoId) {
    PlayListData.videoId = [videoId];
  }

  const playList = await Playlist.create(PlayListData);

  if (!playList) {
    throw new ApiError(409, "playList not created");
  }

  return res
    .status(200)
    .json(
      new apiResponse(
        200,
        { playList },
        "PlayList created successfully and the video is added if videoId was sent"
      )
    );
});
const addToPalyList = asyncHandler(async (req, res) => {
  const { PlayListId, videoId } = req.params; // id
  const owner = req.user?._id;

  if (!(PlayListId && videoId)) {
    throw new ApiError(400, "server failed");
  }
  if (!owner) {
    throw new ApiError(400, "not loggedIn");
  }
  const addvideo = await Playlist.findOneAndUpdate(
    {
      _id: PlayListId,
      owner,
    },
    {
      $addToSet: {
        videoId: videoId,
      },
    },
    {
      new: true,
    }
  );

  // if (!(name && desciption && user)) {
  //   throw new ApiError(400, "Name and Desciption are required");
  // }
  return res
    .status(200)
    .json(new apiResponse(200, { addvideo }, "PlayList Created Successfully"));
});

const removeFromPlayList = asyncHandler(async (req, res) => {
  const { videoId, playListId } = req.params; // id
  const owner = req.user._id;

  if (!(videoId, playListId)) {
    throw new ApiError(409, "Server failed please try again later");
  }

  const removeVideoFromPlayList = await Playlist.findOneAndUpdate(
    {
      _id: new mongoose.Types.ObjectId(playListId),
      owner,
    },
    {
      $pull: {
        videoId: videoId,
      },
    },
    {
      new: true,
    }
  );

  if (!removeVideoFromPlayList) {
    throw new ApiError(404, "server problem!");
  }
  return res
    .status(200)
    .json(
      new apiResponse(
        200,
        { removeVideoFromPlayList },
        "video successfully removed from playlist"
      )
    );
});

const deletePlayList = asyncHandler(async (req, res) => {
  // const { name, description } = req.body;
  const { playListId } = req.params;
  console.log("before");

  if (!playListId) {
    throw new ApiError(304, "playList id is required");
  }
  console.log("after");

  const deletingPlayList = await Playlist.findOneAndDelete({
    _id: new mongoose.Types.ObjectId(playListId),
  });

  if (!deletePlayList) {
    throw new ApiError(299, "server failed");
  }

  return res
    .status(200)
    .json(new apiResponse(200, { deletingPlayList }, "PlayList deleted"));
});

const getPlayList = asyncHandler(async (req, res) => {
  const playListCreator = new mongoose.Types.ObjectId(req.user._id);
  const playList = await Playlist.find({
    owner: playListCreator,
  });
  if (!(playList && playList.length > 0)) {
    throw new ApiError(400, "no playList found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, { playList }, "got successfully"));
});

const getVideo = asyncHandler(async (req, res) => {
  const { PlayListId } = req.params;
  if (!PlayListId) {
    throw new ApiError(400, "require playListId");
  }
  // const playList = await Playlist.findOne({
  //   _id: PlayListId,
  // });

  // const videos = await Video.find({
  //   _id: {
  //     $in: playList.videoId,
  //   },
  // });

  const videos = await Playlist.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(PlayListId),
      },
    },
    {
      $lookup: {
        from: "videos",
        localField: "videoId",
        foreignField: "_id",
        as: "playListVideos",
        pipeline: [
          {
            $lookup: {
              from: "users",
              localField: "owner",
              foreignField: "_id",
              as: "owner",
              pipeline: [
                {
                  $project: {
                    password: 0,
                    refreshToken: 0,
                  },
                },
              ],
            },
          },
          {
            $unwind: "$owner",
          },
        ],
      },
    },
    {
      $project: {
        playListVideos: 1,
      },
    },
  ]);

  if (!videos) {
    throw new ApiError(400, "no video available");
  }

  return res
    .status(200)
    .json(new apiResponse(200, { videos }, "videos got successfully"));
});

export {
  createPlayList,
  addToPalyList,
  removeFromPlayList,
  deletePlayList,
  getPlayList,
  getVideo,
};
